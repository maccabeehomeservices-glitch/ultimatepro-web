import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { UpBack } from '../../components/ui/icons';
import { Button, Card, LoadingSpinner, StepperInput } from '../../components/ui';
import { useSnackbar } from '../../components/ui/Snackbar';
import { inventoryExtraApi, invErrorMessage, asArray, num } from '../../lib/api-inventory-extra';
import { RestockStatusBadge } from './RestockRequests';
import { useAuth } from '../../hooks/useAuth';

// Mirrors Android RestockRequestDetailScreen (Route.RESTOCK_DETAIL = inventory/restock-requests/{requestId}).
// There is no GET-by-id route, so (like Android) the full list is loaded and the request is found by id.
// Pending: per-item fulfill qty (default = qty requested) + "Fulfill Request"
//   -> PUT /inventory/restock-requests/:id/fulfill { items:[{pricebook_item_id, qty_fulfilled}] }, then back.
// Fulfilled: shows each item's fulfilled qty.
export default function RestockRequestDetail() {
  const { requestId } = useParams();
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [qtys, setQtys] = useState({});
  const [fulfilling, setFulfilling] = useState(false);
  const { canDo } = useAuth();
  const canFulfill = canDo('inv_warehouse_edit');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    inventoryExtraApi.getRestockRequests()
      .then((r) => {
        if (!alive) return;
        const found = asArray(r.data).find((x) => String(x.id) === String(requestId)) || null;
        setRequest(found);
        const q = {};
        (found?.items || []).forEach((it) => { q[it.pricebook_item_id] = num(it.qty_requested); });
        setQtys(q);
      })
      .catch((err) => showSnack(invErrorMessage(err, 'Failed to load request'), 'error'))
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [requestId, showSnack]);

  async function fulfill() {
    const items = (request?.items || []).map((it) => ({
      pricebook_item_id: it.pricebook_item_id,
      qty_fulfilled: qtys[it.pricebook_item_id] ?? 0,
    }));
    setFulfilling(true);
    try {
      await inventoryExtraApi.fulfillRestockRequest(requestId, items);
      showSnack('Request fulfilled', 'success');
      navigate('/inventory/restock-requests');
    } catch (err) {
      showSnack(invErrorMessage(err, 'Failed to fulfill request'), 'error');
    } finally {
      setFulfilling(false);
    }
  }

  const pending = request?.status === 'pending';

  return (
    <div className="p-4 max-w-3xl mx-auto pb-24">
      <div className="flex items-center gap-3 mb-4">
        <button
          onClick={() => navigate('/inventory/restock-requests')}
          aria-label="Back"
          className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink"
        >
          <UpBack size={20} />
        </button>
        <h1 className="flex-1 text-xl font-bold text-ink">Restock Request</h1>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : !request ? (
        <p className="text-sm text-muted text-center py-8">Request not found.</p>
      ) : (
        <div className="space-y-3">
          <Card>
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="text-base font-semibold text-ink">Request Details</h2>
              <RestockStatusBadge status={request.status} />
            </div>
            {request.truck_name && <p className="font-medium text-ink">Truck: {request.truck_name}</p>}
            {request.requested_by_name && <p className="text-sm text-muted">Requested by: {request.requested_by_name}</p>}
            {request.created_at && <p className="text-sm text-muted">Date: {String(request.created_at).slice(0, 10)}</p>}
            {request.notes && <p className="text-sm text-muted">Notes: {request.notes}</p>}
            {request.status === 'fulfilled' && request.fulfilled_at && (
              <p className="text-sm text-[#16A34A]">Fulfilled: {String(request.fulfilled_at).slice(0, 10)}</p>
            )}
          </Card>

          <Card>
            <h2 className="text-base font-semibold text-ink mb-2">Items</h2>
            {(request.items || []).length === 0 ? (
              <p className="text-sm text-muted">No items.</p>
            ) : (
              (request.items || []).map((it) => (
                <div key={it.id || it.pricebook_item_id} className="flex items-center gap-3 py-2 border-b border-hairline last:border-0 flex-wrap">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-ink">{it.item_name || '-'}</p>
                    <p className="text-xs text-muted">Requested: {num(it.qty_requested)}</p>
                  </div>
                  {pending ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted">Fulfill</span>
                      <StepperInput
                        value={qtys[it.pricebook_item_id] ?? 0}
                        min={0}
                        onChange={(v) => setQtys((p) => ({ ...p, [it.pricebook_item_id]: v }))}
                      />
                    </div>
                  ) : (
                    <span className="text-sm font-semibold text-[#16A34A]">Fulfilled: {num(it.qty_fulfilled)}</span>
                  )}
                </div>
              ))
            )}
          </Card>

          {/* David 2026-12-18: fulfilling takes warehouse stock = "change warehouse" (server enforced). */}
          {pending && canFulfill && (
            <Button className="w-full" loading={fulfilling} onClick={fulfill}>Fulfill Request</Button>
          )}
        </div>
      )}
    </div>
  );
}
