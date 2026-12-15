import { useState, useEffect, useCallback } from 'react';
import { customersApi } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { Button, Card, Modal } from './ui';
import { UpPlus, UpPin } from './ui/icons';
import { useSnackbar } from './ui/Snackbar';
import AddLocationModal from './AddLocationModal';

// David's 112: a business account's service locations. HQ is the customer's own address.
export default function LocationsCard({ customerId }) {
  const { can } = useAuth();
  const { showSnack } = useSnackbar();
  const [list, setList] = useState([]);
  const [editing, setEditing] = useState(null);   // null | {} (new) | location
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { const r = await customersApi.locations(customerId); setList(r.data?.locations || []); } catch { setList([]); }
  }, [customerId]);
  useEffect(() => { load(); }, [load]);

  const canAdd = can('customers', 'edit_self');
  const canEdit = can('customers', 'full');

  async function remove() {
    setBusy(true);
    try { await customersApi.removeLocation(customerId, removing.id); showSnack('Location removed', 'success'); setRemoving(null); await load(); }
    catch (e) { showSnack(e?.response?.data?.error || 'Could not remove the location', 'error'); }
    finally { setBusy(false); }
  }

  return (
    <Card className="mb-4">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs text-muted font-medium uppercase">Service Locations</p>
        {canAdd && <Button variant="ghost" onClick={() => setEditing({})}><UpPlus size={14} /> Add</Button>}
      </div>
      <div className="space-y-3">
        {(list || []).map(l => (
          <div key={l.id} className="flex items-start gap-3">
            <UpPin size={16} className="text-blue mt-0.5 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-ink">{l.is_hq ? 'HQ' : l.nickname}</p>
              <p className="text-xs text-muted">{[l.address, l.city, l.state, l.zip].filter(Boolean).join(', ') || 'No address'}</p>
              {l.note && <p className="text-xs text-muted">Note: {l.note}</p>}
            </div>
            {!l.is_hq && canEdit && (
              <div className="flex gap-1">
                <Button variant="ghost" onClick={() => setEditing(l)}>Edit</Button>
                <Button variant="ghost" onClick={() => setRemoving(l)}>Remove</Button>
              </div>
            )}
          </div>
        ))}
        {list.length <= 1 && <p className="text-xs text-muted">Add the company's other sites so each job can pick where the work is.</p>}
      </div>

      <AddLocationModal isOpen={!!editing} onClose={() => setEditing(null)} customerId={customerId}
        location={editing?.id ? editing : null} onSaved={async () => { setEditing(null); await load(); }} />

      <Modal isOpen={!!removing} onClose={() => setRemoving(null)} title="Remove location?"
        footer={<div className="flex gap-3">
          <Button variant="outlined" onClick={() => setRemoving(null)} className="flex-1">Cancel</Button>
          <Button loading={busy} onClick={remove} className="flex-1">Remove</Button>
        </div>}>
        <p className="text-sm text-ink">{removing?.nickname} will no longer be offered on new jobs. Past jobs keep their address.</p>
      </Modal>
    </Card>
  );
}
