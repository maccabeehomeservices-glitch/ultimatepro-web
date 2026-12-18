import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Truck, Package, ArrowRight, ClipboardList, Boxes } from 'lucide-react';
import { UpPlus } from '../components/ui/icons';
import { Card, LoadingSpinner, EmptyState, Tabs, StepperInput, Button, Select, Modal, Input } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';
import { useAuth } from '../hooks/useAuth';
import { usersApi } from '../lib/api';
import { inventoryExtraApi, invErrorMessage, asArray, num } from '../lib/api-inventory-extra';
import RequestRestockModal from './inventory/RequestRestockModal';

// Mirrors Android InventoryScreen (InventoryScreens.kt, Route.INVENTORY):
//  - GET /inventory/settings gate; disabled shows "Enable Inventory" (PUT /inventory/settings {enabled:true}).
//  - Header "Restock Requests" button -> /inventory/restock-requests (Android top-bar Assignment icon).
//  - Warehouse tab: search, Add (pricebook materials), qty stepper + Save, Edit (min qty).
//  - Trucks tab: truck cards (View Stock -> /inventory/trucks/:id, Remove), Add Truck.
// Web-only, kept from the earlier web page: "My Truck" tab (tech's own truck + Request Restock,
// which Android offers from the Pricebook screen) and the warehouse "Truck" transfer button.
// David 2026-12-17: each tab follows its own switch on the person's profile (view / edit for
// own truck, warehouse, other techs' trucks). The server enforces the same switches.
const tabList = [
  { id: 'warehouse', label: 'Warehouse', toggle: 'inv_warehouse_view' },
  { id: 'trucks', label: 'Trucks', toggle: 'inv_trucks_view' },
  { id: 'my_truck', label: 'My Truck', toggle: 'inv_own_view' },
];

export default function Inventory() {
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const { user, can, canDo } = useAuth();
  const tabs = tabList.filter(t => canDo(t.toggle));
  // David 2026-12-18: turning inventory on = "change warehouse"; managing trucks = "change other techs' trucks"
  // (both were price book Full, which a tech with "Can edit price book" also has).
  const manager = canDo('inv_warehouse_edit');
  const fleetManager = canDo('inv_trucks_edit');
  const [activeTab, setActiveTab] = useState(tabs[0]?.id || 'my_truck');

  const [settings, setSettings] = useState(null);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [enabling, setEnabling] = useState(false);

  const [warehouse, setWarehouse] = useState([]);
  const [warehouseLoading, setWarehouseLoading] = useState(false);
  const [trucks, setTrucks] = useState([]);
  const [trucksLoading, setTrucksLoading] = useState(false);

  const enabled = !!settings?.enabled;

  const loadWarehouse = useCallback(async () => {
    setWarehouseLoading(true);
    try {
      const r = await inventoryExtraApi.getWarehouse();
      setWarehouse(asArray(r.data));
    } catch (err) {
      showSnack(invErrorMessage(err, 'Failed to load warehouse'), 'error');
    } finally {
      setWarehouseLoading(false);
    }
  }, [showSnack]);

  const loadTrucks = useCallback(async () => {
    setTrucksLoading(true);
    try {
      const r = await inventoryExtraApi.getTrucks();
      setTrucks(asArray(r.data));
    } catch (err) {
      showSnack(invErrorMessage(err, 'Failed to load trucks'), 'error');
    } finally {
      setTrucksLoading(false);
    }
  }, [showSnack]);

  useEffect(() => {
    let alive = true;
    inventoryExtraApi.getSettings()
      .then((r) => { if (alive) setSettings(r.data || {}); })
      .catch(() => { if (alive) setSettings({}); })
      .finally(() => { if (alive) setSettingsLoading(false); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (enabled) { loadWarehouse(); loadTrucks(); }
  }, [enabled, loadWarehouse, loadTrucks]);

  async function enableInventory() {
    setEnabling(true);
    try {
      const r = await inventoryExtraApi.updateSettings(true);
      setSettings(r.data || { enabled: true });
    } catch (err) {
      showSnack(invErrorMessage(err, 'Failed to enable inventory'), 'error');
    } finally {
      setEnabling(false);
    }
  }

  return (
    <div className="p-4 max-w-3xl mx-auto pb-24">
      <div className="flex items-center gap-3 mb-4">
        <h1 className="flex-1 text-xl font-bold text-ink">Inventory</h1>
        {enabled && (
          <Button variant="outlined" onClick={() => navigate('/inventory/restock-requests')}>
            <ClipboardList size={16} /> Restock Requests
          </Button>
        )}
      </div>

      {settingsLoading ? (
        <LoadingSpinner />
      ) : !enabled ? (
        <Card className="max-w-md mx-auto mt-8">
          <div className="flex flex-col items-center text-center gap-3 py-4">
            <Boxes size={56} className="text-blue" />
            <h2 className="text-lg font-bold text-ink">Inventory Management</h2>
            <p className="text-sm text-muted">Track parts across your warehouse and trucks</p>
            {manager
              ? <Button className="w-full" loading={enabling} onClick={enableInventory}>Enable Inventory</Button>
              : <p className="text-sm text-muted">Inventory is not turned on for your company.</p>}
          </div>
        </Card>
      ) : tabs.length === 0 ? (
        <EmptyState icon={Boxes} title="No inventory access" description="Ask the company owner to turn on inventory for your profile." />
      ) : (
        <>
          <Tabs tabs={tabs} active={activeTab} onChange={setActiveTab} />
          <div className="mt-4">
            {activeTab === 'warehouse' && (
              <WarehouseTab
                items={warehouse}
                loading={warehouseLoading}
                trucks={trucks}
                reload={loadWarehouse}
                reloadTrucks={loadTrucks}
                canEdit={canDo('inv_warehouse_edit')}
                canSend={canDo('inv_warehouse_edit') && canDo('inv_trucks_edit')}
              />
            )}
            {activeTab === 'trucks' && (
              <TrucksTab trucks={trucks} loading={trucksLoading} reload={loadTrucks} canManage={fleetManager} />
            )}
            {activeTab === 'my_truck' && <MyTruckTab userId={user?.id} enabled={enabled} />}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Warehouse ────────────────────────────────────────────────────────────────

function WarehouseTab({ items, loading, trucks, reload, reloadTrucks, canEdit, canSend }) {
  const { showSnack } = useSnackbar();
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [transferItem, setTransferItem] = useState(null);

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (items || []).filter((it) => !s
      || (it.item_name || '').toLowerCase().includes(s)
      || (it.sku || '').toLowerCase().includes(s));
  }, [items, search]);

  return (
    <div>
      <div className="flex items-end gap-2 mb-3">
        <Input className="flex-1" placeholder="Search items..." value={search} onChange={(e) => setSearch(e.target.value)} />
        {canEdit && <Button variant="outlined" onClick={() => setShowAdd(true)} aria-label="Add Item">
          <UpPlus size={16} /> Add
        </Button>}
      </div>

      {loading && (items || []).length === 0 ? (
        <LoadingSpinner />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No warehouse items"
          action={!search.trim() && canEdit ? <Button variant="outlined" onClick={() => setShowAdd(true)}>Add first item</Button> : null}
        />
      ) : (
        <div className="space-y-2">
          {filtered.map((item) => (
            <WarehouseItemCard
              key={item.id}
              item={item}
              onEdit={() => setEditItem(item)}
              onTransfer={() => setTransferItem(item)}
              onSaved={reload}
              showSnack={showSnack}
              canEdit={canEdit}
              canSend={canSend}
            />
          ))}
        </div>
      )}

      <AddWarehouseItemModal isOpen={showAdd} onClose={() => setShowAdd(false)} onSaved={reload} />
      <EditMinQtyModal item={editItem} onClose={() => setEditItem(null)} onSaved={reload} />
      <TransferModal
        item={transferItem}
        trucks={trucks}
        onClose={() => setTransferItem(null)}
        onDone={() => { reload(); reloadTrucks(); }}
      />
    </div>
  );
}

function WarehouseItemCard({ item, onEdit, onTransfer, onSaved, showSnack, canEdit, canSend }) {
  const serverQty = num(item.qty_on_hand);
  const [localQty, setLocalQty] = useState(serverQty);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setLocalQty(serverQty); }, [serverQty]);
  const dirty = localQty !== serverQty;

  async function save() {
    setSaving(true);
    try {
      // Android updateWarehouseQty: only qty_on_hand.
      await inventoryExtraApi.updateWarehouseItem(item.id, { qtyOnHand: localQty });
      showSnack('Quantity updated', 'success');
      await onSaved();
    } catch (err) {
      setLocalQty(serverQty);
      showSnack(invErrorMessage(err, 'Failed to update quantity. Try again.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex-1 min-w-0">
          <p className="font-medium text-ink">{item.item_name || '-'}</p>
          {item.sku && <p className="text-xs text-muted">SKU: {item.sku}</p>}
          <p className="text-xs text-muted">Min: {num(item.min_qty)}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canEdit ? <StepperInput value={localQty} onChange={setLocalQty} min={0} /> : <p className="font-semibold text-ink">Qty {serverQty}</p>}
          {canEdit && dirty && <Button variant="success" loading={saving} onClick={save}>Save</Button>}
          {canEdit && <Button variant="outlined" onClick={onEdit}>Edit</Button>}
          {canSend && <Button variant="outlined" onClick={onTransfer}>
            <ArrowRight size={14} /> Truck
          </Button>}
        </div>
      </div>
    </Card>
  );
}

// Android AddWarehouseItemDialog: pick a pricebook material, Qty on Hand, Min Qty -> POST /inventory/warehouse.
function AddWarehouseItemModal({ isOpen, onClose, onSaved }) {
  const { showSnack } = useSnackbar();
  const [materials, setMaterials] = useState([]);
  const [loadingMaterials, setLoadingMaterials] = useState(false);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [qty, setQty] = useState(0);
  const [minQty, setMinQty] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSearch(''); setSelected(null); setQty(0); setMinQty(0);
    setLoadingMaterials(true);
    inventoryExtraApi.getPricebookMaterials()
      .then((r) => setMaterials(asArray(Array.isArray(r.data) ? r.data : r.data?.items)))
      .catch(() => setMaterials([]))
      .finally(() => setLoadingMaterials(false));
  }, [isOpen]);

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (materials || []).filter((m) => !s
      || (m.name || '').toLowerCase().includes(s)
      || (m.sku || '').toLowerCase().includes(s));
  }, [materials, search]);

  async function submit() {
    if (!selected) return;
    setSaving(true);
    try {
      await inventoryExtraApi.upsertWarehouseItem(selected.id, qty, minQty);
      await onSaved();
      onClose();
    } catch (err) {
      showSnack(invErrorMessage(err, 'Failed to add item'), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={selected ? (selected.name || 'Item') : 'Add to Warehouse'}
      footer={
        <>
          <Button variant="outlined" onClick={() => (selected ? setSelected(null) : onClose())}>
            {selected ? 'Back' : 'Cancel'}
          </Button>
          {selected && <Button loading={saving} onClick={submit}>Add to Warehouse</Button>}
        </>
      }
    >
      {!selected ? (
        <div className="space-y-2">
          <Input placeholder="Search by name or SKU..." value={search} onChange={(e) => setSearch(e.target.value)} />
          {loadingMaterials ? (
            <LoadingSpinner />
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted py-3">
              {(materials || []).length === 0 ? 'No materials in pricebook yet' : 'No matches'}
            </p>
          ) : (
            <div className="space-y-2">
              {filtered.map((m) => (
                <Button key={m.id} variant="outlined" className="w-full text-left" onClick={() => setSelected(m)}>
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="min-w-0 truncate">{m.name || '-'}</span>
                    {m.sku && <span className="text-xs text-muted flex-shrink-0">SKU: {m.sku}</span>}
                  </span>
                </Button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {selected.sku && <p className="text-xs text-muted">SKU: {selected.sku}</p>}
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-muted">Qty on Hand</span>
            <StepperInput value={qty} onChange={setQty} min={0} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-muted">Min Qty</span>
            <StepperInput value={minQty} onChange={setMinQty} min={0} />
          </div>
        </div>
      )}
    </Modal>
  );
}

// Android EditQtyDialog: edits only the min qty (low stock threshold).
function EditMinQtyModal({ item, onClose, onSaved }) {
  const { showSnack } = useSnackbar();
  const [minQty, setMinQty] = useState(0);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (item) setMinQty(num(item.min_qty)); }, [item]);

  async function submit() {
    setSaving(true);
    try {
      await inventoryExtraApi.updateWarehouseItem(item.id, { minQty });
      await onSaved();
      onClose();
    } catch (err) {
      showSnack(invErrorMessage(err, 'Failed to save'), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen={!!item}
      onClose={onClose}
      title={item ? `Edit ${item.item_name || 'Item'}` : ''}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>Cancel</Button>
          <Button loading={saving} onClick={submit}>Save</Button>
        </>
      }
    >
      {item && (
        <div className="space-y-3">
          <p className="font-semibold text-ink">{item.item_name}</p>
          {item.sku && <p className="text-xs text-muted">SKU: {item.sku}</p>}
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-muted">Min Qty (low stock threshold)</span>
            <StepperInput value={minQty} onChange={setMinQty} min={0} />
          </div>
        </div>
      )}
    </Modal>
  );
}

// Web-only (kept): move a warehouse item onto a chosen truck. Same server call as Android's
// Send Items: POST /inventory/trucks/:truckId/send-items.
function TransferModal({ item, trucks, onClose, onDone }) {
  const { showSnack } = useSnackbar();
  const [truckId, setTruckId] = useState('');
  const [qty, setQty] = useState(1);
  const [sending, setSending] = useState(false);
  const available = num(item?.qty_on_hand);

  useEffect(() => {
    if (!item) return;
    setTruckId((trucks || []).length === 1 ? String(trucks[0].id) : '');
    setQty(1);
  }, [item, trucks]);

  async function submit() {
    if (!truckId) { showSnack('Select a truck', 'error'); return; }
    setSending(true);
    try {
      await inventoryExtraApi.sendItemsToTruck(truckId, [{
        pricebook_item_id: item.pricebook_item_id,
        qty,
        min_qty: 0,
        is_permanent: false,
      }]);
      showSnack('Transferred', 'success');
      onClose();
      onDone();
    } catch (err) {
      showSnack(invErrorMessage(err, 'Failed to transfer'), 'error');
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal
      isOpen={!!item}
      onClose={onClose}
      title="Transfer to Truck"
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>Cancel</Button>
          <Button loading={sending} onClick={submit}>Transfer</Button>
        </>
      }
    >
      {item && (
        <div className="space-y-4">
          <p className="font-medium text-ink">{item.item_name || '-'}</p>
          <Select
            label="Destination Truck"
            value={truckId}
            onChange={(e) => setTruckId(e.target.value)}
            options={[{ value: '', label: 'Select a truck...' }, ...(trucks || []).map((t) => ({ value: String(t.id), label: t.name || 'Truck' }))]}
          />
          <div>
            <p className="text-sm font-medium text-ink mb-1">Quantity</p>
            <StepperInput value={qty} onChange={setQty} min={1} max={Math.max(available, 1)} />
            <p className="text-xs text-muted mt-1">Available: {available}</p>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ─── Trucks ───────────────────────────────────────────────────────────────────

function TrucksTab({ trucks, loading, reload, canManage }) {
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function deleteTruck() {
    setDeleting(true);
    try {
      await inventoryExtraApi.deleteTruck(confirmDelete.id);
      setConfirmDelete(null);
      await reload();
    } catch (err) {
      showSnack(invErrorMessage(err, 'Failed to remove truck'), 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      {canManage && <div className="flex justify-end mb-3">
        <Button onClick={() => setShowAdd(true)}><UpPlus size={16} /> Add Truck</Button>
      </div>}

      {loading && (trucks || []).length === 0 ? (
        <LoadingSpinner />
      ) : (trucks || []).length === 0 ? (
        <EmptyState
          icon={Truck}
          title="No trucks configured"
          action={canManage ? <Button variant="outlined" onClick={() => setShowAdd(true)}>Add first truck</Button> : null}
        />
      ) : (
        <div className="space-y-2">
          {(trucks || []).map((t) => (
            <Card key={t.id}>
              <div className="flex items-center gap-3 flex-wrap">
                <Truck size={32} className="text-blue flex-shrink-0" />
                <div className="flex-1 min-w-[150px]">
                  <p className="font-semibold text-ink">{t.name || '-'}</p>
                  {t.assigned_to_name && <p className="text-xs text-muted">Assigned: {t.assigned_to_name}</p>}
                  <div className="flex gap-2 text-xs">
                    <span className="text-muted">{num(t.item_count)} items</span>
                    {num(t.low_stock_count) > 0 && <span className="text-[#DC2626]">{num(t.low_stock_count)} low</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outlined" onClick={() => navigate(`/inventory/trucks/${t.id}`)}>View Stock</Button>
                  {canManage && <Button variant="outlined" onClick={() => setEditing(t)}>Edit</Button>}
                  {canManage && <Button variant="danger" onClick={() => setConfirmDelete(t)}>Remove</Button>}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <AddTruckModal isOpen={showAdd} onClose={() => setShowAdd(false)} onSaved={reload} />
      <AddTruckModal isOpen={!!editing} truck={editing} onClose={() => setEditing(null)} onSaved={reload} />

      <Modal
        isOpen={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Remove Truck"
        footer={
          <>
            <Button variant="outlined" onClick={() => setConfirmDelete(null)}>Cancel</Button>
            <Button variant="danger" loading={deleting} onClick={deleteTruck}>Remove</Button>
          </>
        }
      >
        <p className="text-sm text-ink">Remove "{confirmDelete?.name}"? Stock records will be kept.</p>
      </Modal>
    </div>
  );
}

// Android AddTruckDialog: name + "Assigned to" team-member picker (QA#89: the truck is linked
// by user id, which is what My Truck and Restock look up). Body matches CrmRepository.createTruck.
// With `truck` it edits that truck instead (rename, reassign, or "No one" to unassign; David 2026-12-07).
function AddTruckModal({ isOpen, truck, onClose, onSaved }) {
  const { showSnack } = useSnackbar();
  const [name, setName] = useState('');
  const [memberId, setMemberId] = useState('');
  const [members, setMembers] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(truck?.name || ''); setMemberId(truck?.assigned_to_id ? String(truck.assigned_to_id) : '');
    usersApi.list()
      .then((r) => setMembers(asArray(r.data).filter((u) => u.is_active !== false)))
      .catch(() => setMembers([]));
  }, [isOpen, truck]);

  const fullName = (u) => `${u.first_name || ''} ${u.last_name || ''}`.trim();

  async function submit() {
    if (!name.trim()) { showSnack('Truck name is required', 'error'); return; }
    const m = members.find((u) => String(u.id) === memberId)
      || (truck && memberId && memberId === String(truck.assigned_to_id) ? { id: truck.assigned_to_id, first_name: truck.assigned_to_name || '' } : null);
    setSaving(true);
    try {
      if (truck) await inventoryExtraApi.updateTruck(truck.id, name.trim(), m ? m.id : null, m ? fullName(m) : null);
      else await inventoryExtraApi.createTruck(name.trim(), m ? m.id : null, m ? 'tech' : null, m ? fullName(m) : null);
      await onSaved();
      onClose();
    } catch (err) {
      showSnack(invErrorMessage(err, truck ? 'Failed to save truck' : 'Failed to add truck'), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={truck ? 'Edit Truck' : 'Add Truck'}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>Cancel</Button>
          <Button loading={saving} disabled={!name.trim()} onClick={submit}>Save</Button>
        </>
      }
    >
      <div className="space-y-3">
        <Input label="Truck Name *" value={name} onChange={(e) => setName(e.target.value)} />
        <Select
          label="Assigned to"
          value={memberId}
          onChange={(e) => setMemberId(e.target.value)}
          options={[{ value: '', label: 'No one' }, ...members.map((u) => ({ value: String(u.id), label: fullName(u) })),
            // keep a current assignee who is no longer an active member, so Save does not unassign by accident
            ...(truck?.assigned_to_id && !members.some((u) => String(u.id) === String(truck.assigned_to_id))
              ? [{ value: String(truck.assigned_to_id), label: truck.assigned_to_name || 'Current assignee' }] : [])]}
        />
      </div>
    </Modal>
  );
}

// ─── My Truck (web-only, kept) ────────────────────────────────────────────────
// Same lookup Android uses for its Pricebook "Request Restock" shortcut:
// GET /inventory/tech-truck/:userId (truck row or null), then GET /inventory/trucks/:id/stock.
function MyTruckTab({ userId, enabled }) {
  const { showSnack } = useSnackbar();
  const [truck, setTruck] = useState(null);
  const [stock, setStock] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showRestock, setShowRestock] = useState(false);

  useEffect(() => {
    if (!userId) { setLoading(false); return undefined; }
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const r = await inventoryExtraApi.getTechTruck(userId);
        const t = r.data && r.data.id ? r.data : null;
        if (!alive) return;
        setTruck(t);
        if (t) {
          const s = await inventoryExtraApi.getTruckStock(t.id);
          if (alive) setStock(asArray(s.data));
        } else {
          setStock([]);
        }
      } catch (err) {
        showSnack(invErrorMessage(err, 'Failed to load your truck'), 'error');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [userId, showSnack]);

  if (loading) return <LoadingSpinner />;
  if (!truck) {
    return <EmptyState icon={Truck} title="No truck assigned" description="A truck assigned to you will appear here." />;
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-3 flex-wrap">
        <p className="flex-1 font-semibold text-ink">{truck.name}</p>
        {enabled && (
          <Button variant="outlined" onClick={() => setShowRestock(true)}>Request Restock</Button>
        )}
      </div>
      {(stock || []).length === 0 ? (
        <EmptyState icon={Package} title="No stock on your truck" description="Items assigned to your truck will appear here." />
      ) : (
        <div className="space-y-2">
          {(stock || []).map((item) => (
            <Card key={item.id}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-ink">{item.item_name || '-'}</p>
                  {item.sku && <p className="text-xs text-muted">SKU: {item.sku}</p>}
                  <p className="text-xs text-muted">Min: {num(item.min_qty)}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-ink">{num(item.qty_on_hand)}</p>
                  <p className="text-xs text-muted">on hand</p>
                  {item.is_low_stock && <p className="text-xs font-medium text-[#DC2626]">Low Stock</p>}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <RequestRestockModal
        isOpen={showRestock}
        onClose={() => setShowRestock(false)}
        truck={truck}
        truckStock={stock}
      />
    </div>
  );
}
