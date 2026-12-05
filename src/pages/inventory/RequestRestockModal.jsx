import { useEffect, useState } from 'react';
import { Button, Modal, StepperInput } from '../../components/ui';
import { useSnackbar } from '../../components/ui/Snackbar';
import { inventoryExtraApi, invErrorMessage, num } from '../../lib/api-inventory-extra';

// Mirrors Android RequestRestockDialog (InventoryScreens.kt): every truck stock line with a
// checkbox, permanent items preselected at qty 1, qty stepper (min 1) when checked,
// optional notes, "Send Request" posts { truck_id, notes, items:[{pricebook_item_id,item_name,qty_requested}] }.
export default function RequestRestockModal({ isOpen, onClose, truck, truckStock, onSent }) {
  const { showSnack } = useSnackbar();
  const [selected, setSelected] = useState({});
  const [qtys, setQtys] = useState({});
  const [notes, setNotes] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const sel = {};
    const q = {};
    (truckStock || []).forEach((it) => {
      if (it.is_permanent) { sel[it.pricebook_item_id] = true; q[it.pricebook_item_id] = 1; }
    });
    setSelected(sel);
    setQtys(q);
    setNotes('');
  }, [isOpen, truckStock]);

  async function submit() {
    const items = (truckStock || [])
      .filter((it) => selected[it.pricebook_item_id])
      .map((it) => ({
        pricebook_item_id: it.pricebook_item_id,
        item_name: it.item_name,
        qty_requested: qtys[it.pricebook_item_id] || 1,
      }));
    if (items.length === 0) { showSnack('Select at least one item', 'error'); return; }
    setSending(true);
    try {
      await inventoryExtraApi.createRestockRequest(truck.id, notes.trim() || null, items);
      showSnack('Restock request sent', 'success');
      onSent?.();
      onClose();
    } catch (err) {
      showSnack(invErrorMessage(err, 'Failed to send restock request'), 'error');
    } finally {
      setSending(false);
    }
  }

  if (!truck) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Request Restock: ${truck.name || 'Truck'}`}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>Cancel</Button>
          <Button loading={sending} onClick={submit}>Send Request</Button>
        </>
      }
    >
      <div className="space-y-2">
        {(truckStock || []).length === 0 ? (
          <p className="text-sm text-muted">No items configured on this truck.</p>
        ) : (
          (truckStock || []).map((it) => {
            const pid = it.pricebook_item_id;
            const checked = !!selected[pid];
            return (
              <div key={pid} className="flex items-center gap-3 py-1 border-b border-hairline last:border-0">
                <label className="min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer flex-shrink-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      const v = e.target.checked;
                      setSelected((p) => ({ ...p, [pid]: v }));
                      if (v && !qtys[pid]) setQtys((p) => ({ ...p, [pid]: 1 }));
                    }}
                    className="w-5 h-5 rounded accent-blue"
                  />
                </label>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{it.item_name || '-'}</p>
                  <p className="text-xs text-muted">On hand: {num(it.qty_on_hand)}</p>
                </div>
                {checked && (
                  <StepperInput
                    value={qtys[pid] || 1}
                    min={1}
                    onChange={(v) => setQtys((p) => ({ ...p, [pid]: v }))}
                  />
                )}
              </div>
            );
          })
        )}
        <div className="pt-2">
          <label className="block text-[12px] font-medium text-muted mb-1">Notes (optional)</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-[11px] border border-hairline px-3 py-2 text-[16px] text-ink bg-card focus:outline-none focus:ring-2 focus:ring-blue"
          />
        </div>
      </div>
    </Modal>
  );
}
