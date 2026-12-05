import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardList } from 'lucide-react';
import { UpBack } from '../../components/ui/icons';
import { Badge, Card, EmptyState, LoadingSpinner, Tabs } from '../../components/ui';
import { useSnackbar } from '../../components/ui/Snackbar';
import { inventoryExtraApi, invErrorMessage, asArray } from '../../lib/api-inventory-extra';

// Mirrors Android RestockRequestsScreen (Route.RESTOCK_REQUESTS = inventory/restock-requests):
// All / Pending / Fulfilled filter (default All), tap a card to open the detail screen.
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'fulfilled', label: 'Fulfilled' },
];

export function RestockStatusBadge({ status }) {
  // Android: pending = Orange, otherwise Green. Badge keys 'partial' (orange) and 'paid' (green).
  const label = (status || '').replace(/^\w/, (c) => c.toUpperCase());
  return <Badge variant={status === 'pending' ? 'partial' : 'paid'} label={label} />;
}

export default function RestockRequests() {
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const [filter, setFilter] = useState('all');
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    inventoryExtraApi.getRestockRequests(filter)
      .then((r) => { if (alive) setRequests(asArray(r.data)); })
      .catch((err) => showSnack(invErrorMessage(err, 'Failed to load restock requests'), 'error'))
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [filter, showSnack]);

  return (
    <div className="p-4 max-w-3xl mx-auto pb-24">
      <div className="flex items-center gap-3 mb-4">
        <button
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink"
        >
          <UpBack size={20} />
        </button>
        <h1 className="flex-1 text-xl font-bold text-ink">Restock Requests</h1>
      </div>

      <Tabs tabs={FILTERS} active={filter} onChange={setFilter} />

      <div className="mt-4">
        {loading && requests.length === 0 ? (
          <LoadingSpinner />
        ) : requests.length === 0 ? (
          <EmptyState icon={ClipboardList} title="No restock requests" />
        ) : (
          <div className="space-y-2">
            {(requests || []).map((req) => {
              const count = (req.items || []).length;
              return (
                <Card key={req.id} onClick={() => navigate(`/inventory/restock-requests/${req.id}`)} className="min-h-[44px]">
                  <div className="flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-ink">{req.truck_name || 'Unknown truck'}</p>
                      {req.requested_by_name && <p className="text-xs text-muted">By: {req.requested_by_name}</p>}
                      {req.created_at && <p className="text-xs text-muted">{String(req.created_at).slice(0, 10)}</p>}
                      <p className="text-xs text-muted">{count} item{count !== 1 ? 's' : ''}</p>
                    </div>
                    <RestockStatusBadge status={req.status} />
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
