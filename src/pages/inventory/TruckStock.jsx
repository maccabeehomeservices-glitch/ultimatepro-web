import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Package, AlertTriangle, ClipboardList, Inbox, Loader2 } from 'lucide-react';
import { UpBack, UpPlus } from '../../components/ui/icons';
import { Badge, Button, Card, EmptyState, Input, LoadingSpinner, Modal, StepperInput, Toggle } from '../../components/ui';
import { useSnackbar } from '../../components/ui/Snackbar';
import { useAuth } from '../../hooks/useAuth';
import { inventoryExtraApi, invErrorMessage, asArray, num } from '../../lib/api-inventory-extra';
import RequestRestockModal from './RequestRestockModal';

// Mirrors Android TruckStockScreen (InventoryScreens.kt, Route.TRUCK_STOCK = inventory/trucks/{truckId}).
// Qty stepper auto-saves 800ms after the last tap and applies the DIFFERENCE like Android
// InventoryViewModel.updateTruckQty: diff > 0 -> POST send-items (warehouse to truck),
// diff < 0 -> POST return-items (truck to warehouse). Remove = DELETE stock row (server returns
// its qty to the warehouse). Send Items = AddTruckStockDialog -> POST send-items.
export default function TruckStock() {
  const { truckId } = useParams();
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();

  const [truck, setTruck] = useState(null);
  const [stock, setStock] = useState([]);
  const [warehouse, setWarehouse] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showSend, setShowSend] = useState(false);
  const [showRestock, setShowRestock] = useState(false);
  // Moving stock on or off a truck goes through the warehouse, so it needs the warehouse edit
  // switch plus edit on this truck (own truck or other techs' trucks). Same check on the server.
  const { user, canDo } = useAuth();
  const ownTruck = truck?.assigned_to_type === 'tech' && truck?.assigned_to_id === user?.id;
  const canMove = canDo('inv_warehouse_edit') && canDo(ownTruck ? 'inv_own_edit' : 'inv_trucks_edit');

  const loadStock = useCallback(async () => {
    try {
      const r = await inventoryExtraApi.getTruckStock(truckId);
      setStock(asArray(r.data));
    } catch (err) {
      showSnack(invErrorMessage(err, 'Failed to load truck stock'), 'error');
    }
  }, [truckId, showSnack]);

  const loadWarehouse = useCallback(async () => {
    try {
      const r = await inventoryExtraApi.getWarehouse();
      setWarehouse(asArray(r.data));
    } catch { /* keep previous */ }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const r = await inventoryExtraApi.getTrucks();
        if (alive) setTruck(asArray(r.data).find((t) => String(t.id) === String(truckId)) || null);
      } catch { /* title falls back */ }
      await Promise.all([loadStock(), loadWarehouse()]);
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, [truckId, loadStock, loadWarehouse]);

  const reloadAll = useCallback(() => Promise.all([loadStock(), loadWarehouse()]), [loadStock, loadWarehouse]);

  const lowCount = (stock || []).filter((it) => it.is_low_stock).length;

  return (
    <div className="p-4 max-w-3xl mx-auto pb-24">
      <div className="flex items-center gap-3 mb-4">
        <button
          onClick={() => navigate('/inventory')}
          aria-label="Back"
          className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink"
        >
          <UpBack size={20} />
        </button>
        <h1 className="flex-1 min-w-0 text-xl font-bold text-ink truncate">{truck?.name || 'Truck Stock'}</h1>
        {canMove && <Button variant="outlined" onClick={() => setShowSend(true)} aria-label="Add Item">
          <UpPlus size={16} />
        </Button>}
        <Button variant="outlined" onClick={() => navigate('/inventory/restock-requests')} aria-label="Restock Requests">
          <ClipboardList size={16} />
        </Button>
      </div>

      {lowCount > 0 && (
        <div className="flex items-center gap-2 mb-3 p-3 rounded-[11px] border border-[#DC2626] bg-red-50 text-[#DC2626]">
          <AlertTriangle size={18} className="flex-shrink-0" />
          <span className="text-sm">
            {lowCount} item{lowCount !== 1 ? 's' : ''} low. Consider restocking.
          </span>
        </div>
      )}

      {loading && stock.length === 0 ? (
        <LoadingSpinner />
      ) : stock.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No items on this truck"
          action={canMove ? <Button variant="outlined" onClick={() => setShowSend(true)}>Send items to truck</Button> : null}
        />
      ) : (
        <div className="space-y-2">
          {(stock || []).map((item) => (
            <TruckStockItemCard
              key={item.id}
              item={item}
              truckId={truckId}
              warehouseQty={num((warehouse || []).find((w) => w.pricebook_item_id === item.pricebook_item_id)?.qty_on_hand)}
              onChanged={reloadAll}
              canMove={canMove}
            />
          ))}
        </div>
      )}

      <div className="flex gap-2 mt-4 flex-wrap">
        {canMove && <Button className="flex-1" onClick={() => setShowSend(true)}>
          <Inbox size={16} /> Send Items
        </Button>}
        <Button className="flex-1" onClick={() => navigate('/inventory/restock-requests')}>
          <ClipboardList size={16} /> Requests
        </Button>
        {/* Web-only: kept from the old web Trucks tab (Android requests restock from the Pricebook screen). */}
        {truck && stock.length > 0 && (
          <Button variant="outlined" className="w-full" onClick={() => setShowRestock(true)}>
            Request Restock
          </Button>
        )}
      </div>

      <SendItemsModal
        isOpen={showSend}
        onClose={() => setShowSend(false)}
        truckId={truckId}
        warehouseItems={warehouse}
        onSent={reloadAll}
      />

      <RequestRestockModal
        isOpen={showRestock}
        onClose={() => setShowRestock(false)}
        truck={truck}
        truckStock={stock}
      />
    </div>
  );
}

function TruckStockItemCard({ item, truckId, warehouseQty, onChanged, canMove }) {
  const { showSnack } = useSnackbar();
  const serverQty = num(item.qty_on_hand);
  const maxQty = serverQty + warehouseQty;
  const [localQty, setLocalQty] = useState(serverQty);
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  // True between a successful save and the reload that brings the new server qty.
  // Blocks a second send/return of the same diff if that reload fails.
  const awaitingServer = useRef(false);

  // Reset to the server value whenever the server value changes (after a reload).
  useEffect(() => { awaitingServer.current = false; setLocalQty(serverQty); }, [serverQty]);

  // Debounced auto-save, 800ms after the last change (Android LaunchedEffect(localQty) + delay(800)).
  useEffect(() => {
    if (saving || awaitingServer.current || localQty === serverQty) return undefined;
    const t = setTimeout(async () => {
      const diff = localQty - serverQty;
      setSaving(true);
      try {
        if (diff > 0) {
          await inventoryExtraApi.sendItemsToTruck(truckId, [{
            pricebook_item_id: item.pricebook_item_id,
            qty: diff,
            min_qty: num(item.min_qty),
            is_permanent: !!item.is_permanent,
          }]);
        } else {
          await inventoryExtraApi.returnItemsFromTruck(truckId, [{
            pricebook_item_id: item.pricebook_item_id,
            qty: -diff,
          }]);
        }
        awaitingServer.current = true;
        await onChanged();
      } catch (err) {
        setLocalQty(serverQty);
        showSnack(invErrorMessage(err, 'Failed to update quantity. Try again.'), 'error');
      } finally {
        setSaving(false);
      }
    }, 800);
    return () => clearTimeout(t);
  }, [localQty, serverQty, saving]); // eslint-disable-line react-hooks/exhaustive-deps

  async function remove() {
    setRemoving(true);
    try {
      await inventoryExtraApi.deleteTruckStockItem(truckId, item.id);
      setConfirmRemove(false);
      await onChanged();
    } catch (err) {
      showSnack(invErrorMessage(err, 'Failed to remove item. Try again.'), 'error');
    } finally {
      setRemoving(false);
    }
  }

  return (
    <Card>
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex-1 min-w-[150px]">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-medium text-ink">{item.item_name || '-'}</p>
            {item.is_permanent && <Badge variant="sent" label="Permanent" />}
          </div>
          {item.sku && <p className="text-xs text-muted">SKU: {item.sku}</p>}
          <p className="text-xs text-muted">Min: {num(item.min_qty)}</p>
        </div>
        <div className="flex items-center gap-2">
          {saving && <Loader2 size={18} className="animate-spin text-muted" />}
          {canMove ? (
            <div className={saving ? 'pointer-events-none opacity-60' : ''}>
              <StepperInput value={localQty} onChange={setLocalQty} min={0} max={maxQty} />
            </div>
          ) : <p className="font-semibold text-ink">Qty {serverQty}</p>}
          {canMove && <Button variant="danger" onClick={() => setConfirmRemove(true)} disabled={saving}>Remove</Button>}
        </div>
      </div>

      <Modal
        isOpen={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title="Remove Item"
        footer={
          <>
            <Button variant="outlined" onClick={() => setConfirmRemove(false)}>Cancel</Button>
            <Button variant="danger" loading={removing} onClick={remove}>Remove</Button>
          </>
        }
      >
        <p className="text-sm text-ink">
          Remove "{item.item_name}" from truck? {serverQty} unit{serverQty !== 1 ? 's' : ''} will be returned to warehouse.
        </p>
      </Modal>
    </Card>
  );
}

// Mirrors Android AddTruckStockDialog: pick a warehouse item, qty to send (1..warehouse qty),
// min qty, permanent switch. Body: { items:[{pricebook_item_id, qty, min_qty, is_permanent}] }.
function SendItemsModal({ isOpen, onClose, truckId, warehouseItems, onSent }) {
  const { showSnack } = useSnackbar();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [qty, setQty] = useState(1);
  const [minQty, setMinQty] = useState(0);
  const [isPermanent, setIsPermanent] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (isOpen) { setSearch(''); setSelected(null); setQty(1); setMinQty(0); setIsPermanent(false); }
  }, [isOpen]);

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (warehouseItems || []).filter((w) => !s
      || (w.item_name || '').toLowerCase().includes(s)
      || (w.sku || '').toLowerCase().includes(s));
  }, [search, warehouseItems]);

  async function submit() {
    if (!selected) return;
    setSending(true);
    try {
      await inventoryExtraApi.sendItemsToTruck(truckId, [{
        pricebook_item_id: selected.pricebook_item_id,
        qty,
        min_qty: minQty,
        is_permanent: isPermanent,
      }]);
      await onSent();
      onClose();
    } catch (err) {
      showSnack(invErrorMessage(err, 'Failed to send items'), 'error');
    } finally {
      setSending(false);
    }
  }

  const available = num(selected?.qty_on_hand);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={selected ? (selected.item_name || 'Item') : 'Add to Truck'}
      footer={
        <>
          <Button variant="outlined" onClick={() => (selected ? setSelected(null) : onClose())}>
            {selected ? 'Back' : 'Cancel'}
          </Button>
          {selected && <Button loading={sending} onClick={submit}>Add to Truck</Button>}
        </>
      }
    >
      {!selected ? (
        <div className="space-y-2">
          <Input placeholder="Search warehouse items..." value={search} onChange={(e) => setSearch(e.target.value)} />
          {filtered.length === 0 ? (
            <p className="text-sm text-muted py-3">
              {(warehouseItems || []).length === 0 ? 'No items in warehouse yet' : 'No matches'}
            </p>
          ) : (
            <div className="space-y-2">
              {filtered.map((w) => (
                <Button
                  key={w.id}
                  variant="outlined"
                  className="w-full text-left"
                  onClick={() => { setSelected(w); setQty(1); }}
                >
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="min-w-0 truncate">{w.item_name || '-'}</span>
                    {w.sku && <span className="text-xs text-muted flex-shrink-0">SKU: {w.sku}</span>}
                  </span>
                </Button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {selected.sku && <p className="text-xs text-muted">SKU: {selected.sku}</p>}
          <p className="text-xs text-muted">Available in warehouse: {available}</p>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-muted">Qty to Send</span>
            <StepperInput value={qty} onChange={setQty} min={1} max={Math.max(available, 1)} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-muted">Min Qty</span>
            <StepperInput value={minQty} onChange={setMinQty} min={0} />
          </div>
          <div className="flex items-center justify-between gap-3 min-h-[44px]">
            <span className="text-sm text-ink">Permanent item on this truck</span>
            <Toggle checked={isPermanent} onChange={(e) => setIsPermanent(e.target.checked)} />
          </div>
        </div>
      )}
    </Modal>
  );
}
