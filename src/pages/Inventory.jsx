import { useState } from 'react';
import { Truck, Package, ArrowRight } from 'lucide-react';
import { useGet, useMutation } from '../hooks/useApi';
import { Card, LoadingSpinner, EmptyState, Tabs, StepperInput, Button, Select, Modal } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';
import { useAuth } from '../hooks/useAuth';
import api, { inventoryApi } from '../lib/api';

const tabList = [
  { id: 'warehouse', label: 'Warehouse' },
  { id: 'trucks', label: 'Trucks' },
  { id: 'my_truck', label: 'My Truck' },
  { id: 'requests', label: 'Restock Requests' },
];

export default function Inventory() {
  const { showSnack } = useSnackbar();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('warehouse');
  const [selectedTruckId, setSelectedTruckId] = useState('');
  const [itemQtys, setItemQtys] = useState({});
  const [saving, setSaving] = useState({});

  // Truck stock editable qty
  const [truckItemQtys, setTruckItemQtys] = useState({});
  const [savingTruck, setSavingTruck] = useState({});

  // Transfer modal
  const [transferItem, setTransferItem] = useState(null); // warehouse item
  const [transferTruckId, setTransferTruckId] = useState('');
  const [transferQty, setTransferQty] = useState(1);
  const [transferring, setTransferring] = useState(false);

  // Restock modal
  const [restockModal, setRestockModal] = useState(false);
  const [restockItems, setRestockItems] = useState([]);
  const [restockSending, setRestockSending] = useState(false);

  // Restock requests tab
  const [requestStatus, setRequestStatus] = useState('pending');

  const { data: warehouseData, loading: warehouseLoading, refetch: refetchWarehouse } = useGet(
    activeTab === 'warehouse' ? '/inventory/warehouse' : null, [activeTab]
  );
  const { data: trucksData, loading: trucksLoading } = useGet('/inventory/trucks');
  const { data: truckStockData, loading: truckStockLoading, refetch: refetchTruckStock } = useGet(
    activeTab === 'trucks' && selectedTruckId ? `/inventory/trucks/${selectedTruckId}/stock` : null,
    [selectedTruckId]
  );
  const { data: myTruckData, loading: myTruckLoading } = useGet(
    activeTab === 'my_truck' && user?.id ? `/inventory/tech-truck/${user.id}` : null,
    [activeTab, user?.id]
  );
  const { data: requestsData } = useGet(
    activeTab === 'requests' ? `/inventory/restock-requests${requestStatus !== 'all' ? `?status=${requestStatus}` : ''}` : null,
    [activeTab, requestStatus]
  );
  const { mutate } = useMutation();

  const myTruckItems = myTruckData?.items || myTruckData?.stock || (Array.isArray(myTruckData) ? myTruckData : []);

  const warehouseItems = warehouseData?.items || warehouseData || [];
  const trucks = trucksData?.trucks || trucksData || [];
  const truckStock = truckStockData?.items || truckStockData || [];

  const truckOptions = trucks.map((t) => ({ value: t.id || t._id, label: t.name || t.truck_name || `Truck ${t.id}` }));

  function getQty(item) {
    const id = item.id || item._id;
    return itemQtys[id] !== undefined ? itemQtys[id] : Number(item.qty_on_hand ?? item.quantity ?? item.qty ?? 0);
  }

  function setQty(item, qty) {
    const id = item.id || item._id;
    setItemQtys((prev) => ({ ...prev, [id]: qty }));
  }

  function getTruckQty(item) {
    const id = item.id || item._id;
    return truckItemQtys[id] !== undefined ? truckItemQtys[id] : Number(item.qty_on_hand ?? item.quantity ?? item.qty ?? 0);
  }

  function setTruckQty(item, qty) {
    const id = item.id || item._id;
    setTruckItemQtys((prev) => ({ ...prev, [id]: qty }));
  }

  async function saveWarehouseItem(item) {
    const id = item.id || item._id;
    const qty = getQty(item);
    setSaving((prev) => ({ ...prev, [id]: true }));
    try {
      // QA#49: the server reads qty_on_hand (it ignored `quantity`, so nothing changed while
      // the screen said "Quantity updated").
      await mutate('put', `/inventory/warehouse/${id}`, { qty_on_hand: qty });
      showSnack('Quantity updated', 'success');
      refetchWarehouse();
    } catch {
      showSnack('Failed to update', 'error');
    } finally {
      setSaving((prev) => ({ ...prev, [id]: false }));
    }
  }

  async function saveTruckItem(item) {
    const itemId = item.id || item._id;
    const qty = getTruckQty(item);
    setSavingTruck((prev) => ({ ...prev, [itemId]: true }));
    try {
      await inventoryApi.updateTruckStockItem(selectedTruckId, itemId, qty, item.min_qty);
      showSnack('Quantity updated', 'success');
      refetchTruckStock();
    } catch {
      showSnack('Failed to update', 'error');
    } finally {
      setSavingTruck((prev) => ({ ...prev, [itemId]: false }));
    }
  }

  function openRestockModal() {
    setRestockItems(truckStock.map(item => ({
      // QA#51: restock lines reference the PRICEBOOK item (this was the truck-stock row id,
      // which broke the foreign key and fulfilment).
      id: item.pricebook_item_id,
      name: item.item_name,
      sku: item.sku || '',
      checked: false,
      qty_requested: 1,
    })));
    setRestockModal(true);
  }

  async function handleRestockRequest() {
    const selected = restockItems.filter(i => i.checked);
    if (selected.length === 0) { showSnack('Select at least one item', 'error'); return; }
    setRestockSending(true);
    try {
      await inventoryApi.createRestockRequest(
        selectedTruckId,
        selected.map(i => ({
          pricebook_item_id: i.id,
          item_name: i.name,
          qty_requested: i.qty_requested,
        })),
        ''
      );
      showSnack('Restock request sent to office!', 'success');
      setRestockModal(false);
    } catch {
      showSnack('Failed to send restock request', 'error');
    } finally {
      setRestockSending(false);
    }
  }

  function openTransfer(item) {
    setTransferItem(item);
    setTransferTruckId(trucks.length === 1 ? (trucks[0].id || trucks[0]._id) : '');
    setTransferQty(1);
  }

  async function handleTransfer() {
    if (!transferTruckId) { showSnack('Select a truck', 'error'); return; }
    setTransferring(true);
    try {
      // Warehouse → truck stock move. Uses the registered send-items endpoint
      // (truckId in the path, items[] body) — mirrors Android. The old
      // POST /inventory/transfer was never registered (404).
      await api.post(`/inventory/trucks/${transferTruckId}/send-items`, {
        items: [{
          // QA#50: the pricebook item, not the warehouse row id (the stock check found no row → 400).
          pricebook_item_id: transferItem.pricebook_item_id,
          qty: transferQty,
          min_qty: 0,
          is_permanent: false,
        }],
      });
      showSnack('Transferred', 'success');
      setTransferItem(null);
      refetchWarehouse();
      if (selectedTruckId === transferTruckId) refetchTruckStock();
    } catch {
      showSnack('Failed to transfer', 'error');
    } finally {
      setTransferring(false);
    }
  }

  return (
    <div className="p-4 max-w-3xl mx-auto">
      <h1 className="text-xl font-bold text-ink mb-4">Inventory</h1>

      <Tabs tabs={tabList} active={activeTab} onChange={setActiveTab} />

      <div className="mt-4">
        {activeTab === 'warehouse' && (
          warehouseLoading ? <LoadingSpinner /> :
          warehouseItems.length === 0 ? (
            <EmptyState icon={Package} title="No warehouse items" description="Add items to track warehouse inventory." />
          ) : (
            <div className="space-y-2">
              {warehouseItems.map((item) => {
                const id = item.id || item._id;
                return (
                  <Card key={id}>
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-ink">{item.item_name || '-'}</p>
                        {item.sku && <p className="text-xs text-muted">SKU: {item.sku}</p>}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <StepperInput value={getQty(item)} onChange={(v) => setQty(item, v)} min={0} />
                        <Button
                          size="sm"
                          variant="outlined"
                          loading={saving[id]}
                          onClick={() => saveWarehouseItem(item)}
                          disabled={getQty(item) === Number(item.qty_on_hand ?? item.quantity ?? item.qty ?? 0)}
                        >
                          Save
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => openTransfer(item)}
                        >
                          <ArrowRight size={14} /> Truck
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )
        )}

        {activeTab === 'my_truck' && (
          myTruckLoading ? <LoadingSpinner /> :
          myTruckItems.length === 0 ? (
            <EmptyState icon={Truck} title="No stock on your truck" description="Items assigned to your truck will appear here." />
          ) : (
            <div className="space-y-2">
              {myTruckItems.map((item) => {
                const id = item.id || item._id;
                return (
                  <Card key={id}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-ink">{item.item_name || '-'}</p>
                        {item.sku && <p className="text-xs text-muted">SKU: {item.sku}</p>}
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-ink">{item.qty_on_hand ?? item.quantity ?? item.qty ?? 0}</p>
                        <p className="text-xs text-muted">on hand</p>
                        {item.min_qty != null && (item.qty_on_hand ?? item.quantity ?? item.qty ?? 0) < item.min_qty && (
                          <span className="text-xs bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full font-medium">Low Stock</span>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )
        )}

        {activeTab === 'trucks' && (
          trucksLoading ? <LoadingSpinner /> : (
            <div className="space-y-4">
              <Select
                label="Select Truck"
                value={selectedTruckId}
                onChange={(e) => { setSelectedTruckId(e.target.value); setTruckItemQtys({}); }}
                options={truckOptions}
                placeholder="Choose a truck..."
              />
              {selectedTruckId && (
                truckStockLoading ? <LoadingSpinner /> :
                truckStock.length === 0 ? (
                  <EmptyState icon={Truck} title="No stock" description="No inventory assigned to this truck." />
                ) : (
                  <div className="space-y-2">
                    {truckStock.map((item) => {
                      const id = item.id || item._id;
                      return (
                        <Card key={id}>
                          <div className="flex items-center justify-between gap-3 flex-wrap">
                            <div className="flex-1 min-w-0">
                              <p className="font-medium text-ink">{item.item_name || '-'}</p>
                              {item.sku && <p className="text-xs text-muted">SKU: {item.sku}</p>}
                            </div>
                            <div className="flex items-center gap-2">
                              <StepperInput value={getTruckQty(item)} onChange={(v) => setTruckQty(item, v)} min={0} />
                              <Button
                                size="sm"
                                variant="outlined"
                                loading={savingTruck[id]}
                                onClick={() => saveTruckItem(item)}
                                disabled={getTruckQty(item) === Number(item.qty_on_hand ?? item.quantity ?? item.qty ?? 0)}
                              >
                                Save
                              </Button>
                            </div>
                          </div>
                        </Card>
                      );
                    })}
                    <Button variant="outlined" onClick={openRestockModal} className="w-full mt-2">
                      Request Restock
                    </Button>
                  </div>
                )
              )}
              {!selectedTruckId && trucks.length === 0 && (
                <EmptyState icon={Truck} title="No trucks" description="No trucks configured." />
              )}
            </div>
          )
        )}

        {activeTab === 'requests' && (
          <>
            <div className="flex gap-2 mb-3">
              {['pending', 'fulfilled', 'all'].map(s => (
                <button
                  key={s}
                  onClick={() => setRequestStatus(s)}
                  className={requestStatus === s
                    ? 'px-3 py-1.5 bg-blue text-white rounded-full text-sm font-medium min-h-[36px]'
                    : 'px-3 py-1.5 bg-card border border-hairline text-ink rounded-full text-sm min-h-[36px]'}
                >
                  {s === 'pending' ? 'Pending' : s === 'fulfilled' ? 'Fulfilled' : 'All'}
                </button>
              ))}
            </div>

            {(requestsData?.requests || requestsData || []).length === 0 ? (
              <div className="text-center text-muted py-8">
                No {requestStatus === 'all' ? '' : requestStatus + ' '}restock requests yet.
              </div>
            ) : (
              <div className="space-y-3">
                {(requestsData?.requests || requestsData || []).map(req => (
                  <div key={req.id} className="bg-card rounded-2xl shadow-sm border border-hairline p-4">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-ink">
                          {req.truck_name || '-'}
                        </p>
                        <p className="text-xs text-muted">
                          Requested by {req.requested_by_name || '-'} · {req.created_at ? new Date(req.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '-'}
                        </p>
                      </div>
                      <span className={req.status === 'pending'
                        ? 'px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full text-xs font-medium ml-2 flex-shrink-0'
                        : 'px-2 py-0.5 bg-green-100 text-green-700 rounded-full text-xs font-medium ml-2 flex-shrink-0'}>
                        {req.status}
                      </span>
                    </div>
                    {(req.items || []).length > 0 && (
                      <div className="mt-2 pt-2 border-t border-hairline">
                        {(req.items || []).map((it, i) => (
                          <div key={i} className="flex justify-between text-sm py-0.5">
                            <span className="text-ink">{it.item_name || '-'}</span>
                            <span className="text-muted">Qty: {it.qty_requested || 0}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {req.notes && (
                      <p className="text-xs text-muted mt-2 italic">"{req.notes}"</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Restock Modal */}
      <Modal
        isOpen={restockModal}
        onClose={() => setRestockModal(false)}
        title="Request Restock"
        footer={
          <>
            <Button variant="outlined" onClick={() => setRestockModal(false)}>Cancel</Button>
            <Button loading={restockSending} onClick={handleRestockRequest}>Send Request</Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-muted">Select items you need restocked and enter the quantity needed.</p>
          {restockItems.map((item, i) => (
            <div key={item.id} className="flex items-center gap-3 py-2 border-b border-hairline last:border-0">
              <input
                type="checkbox"
                checked={item.checked}
                onChange={e => setRestockItems(prev => prev.map((it, j) => j === i ? { ...it, checked: e.target.checked } : it))}
                className="w-5 h-5 rounded accent-blue flex-shrink-0"
              />
              <span className="flex-1 text-sm font-medium text-ink min-w-0 truncate">{item.name}</span>
              {item.checked && (
                <StepperInput
                  value={item.qty_requested}
                  min={1}
                  onChange={v => setRestockItems(prev => prev.map((it, j) => j === i ? { ...it, qty_requested: v } : it))}
                />
              )}
            </div>
          ))}
        </div>
      </Modal>

      {/* Transfer Modal */}
      <Modal
        isOpen={Boolean(transferItem)}
        onClose={() => setTransferItem(null)}
        title={transferItem ? `Transfer ${transferItem.name}` : 'Transfer'}
        footer={
          <>
            <Button variant="outlined" onClick={() => setTransferItem(null)}>Cancel</Button>
            <Button loading={transferring} onClick={handleTransfer}>Transfer</Button>
          </>
        }
      >
        {transferItem && (
          <div className="space-y-4">
            <Select
              label="Destination Truck"
              value={transferTruckId}
              onChange={(e) => setTransferTruckId(e.target.value)}
              options={[{ value: '', label: 'Select a truck...' }, ...truckOptions]}
            />
            <div>
              <p className="text-sm font-medium text-ink mb-1">Quantity</p>
              <StepperInput
                value={transferQty}
                onChange={setTransferQty}
                min={1}
                max={Number(transferItem.qty_on_hand ?? transferItem.quantity ?? transferItem.qty ?? 0)}
              />
              <p className="text-xs text-muted mt-1">
                Available: {Number(transferItem.qty_on_hand ?? transferItem.quantity ?? transferItem.qty ?? 0)}
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
