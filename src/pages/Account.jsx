// David 2026-12-11 (his 78 / QA#126): everyone (technicians included, owner included) can
// edit their own team details and remove themselves from the team, or rejoin, without
// being locked out. The login (email, password, role, access) is separate and stays.
// Same as Android More > My Account.
import { useEffect, useState } from 'react';
import api from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { Card, Button, Input, Modal, Badge } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';

export default function Account() {
  const { user } = useAuth();
  const { showSnack } = useSnackbar();
  const [me, setMe] = useState(null);
  const [form, setForm] = useState({ first_name: '', last_name: '', phone: '' });
  const [saving, setSaving] = useState(false);
  const [leaveConfirm, setLeaveConfirm] = useState(false);

  async function load() {
    try {
      const r = await api.get('/auth/me');
      const u = r.data?.user || r.data;
      setMe(u);
      setForm({ first_name: u.first_name || '', last_name: u.last_name || '', phone: u.phone || '' });
    } catch { /* keep the form empty */ }
  }
  useEffect(() => { load(); }, []);

  async function save() {
    if (!form.first_name.trim()) { showSnack('First name is required', 'error'); return; }
    setSaving(true);
    try {
      await api.put('/auth/me', { first_name: form.first_name.trim(), last_name: form.last_name.trim() || undefined, phone: form.phone.trim() });
      showSnack('Your details were saved', 'success');
      load();
    } catch (err) { showSnack(err?.response?.data?.error || 'Could not save your details', 'error'); }
    finally { setSaving(false); }
  }

  async function setOnTeam(onTeam) {
    try {
      await api.put('/auth/me/team', { on_team: onTeam });
      setLeaveConfirm(false);
      showSnack(onTeam ? 'You are back on the team' : 'You were removed from the team. Your login still works.', 'success');
      load();
    } catch (err) { showSnack(err?.response?.data?.error || 'Could not update your team membership', 'error'); }
  }

  const onTeam = me ? me.on_team !== false : true;

  return (
    <div className="p-4 max-w-xl mx-auto">
      <h1 className="text-xl font-bold text-ink mb-4">My Account</h1>
      <Card className="mb-4">
        <p className="text-xs text-muted uppercase font-medium mb-3">My details</p>
        <div className="space-y-3">
          <Input label="First name *" value={form.first_name} onChange={e => setForm(f => ({ ...f, first_name: e.target.value }))} />
          <Input label="Last name" value={form.last_name} onChange={e => setForm(f => ({ ...f, last_name: e.target.value }))} />
          <Input label="Phone" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
          <p className="text-xs text-muted">Sign-in email: {me?.email || user?.email}. Your email, password and access are managed separately.</p>
          <Button loading={saving} onClick={save} className="w-full">Save</Button>
        </div>
      </Card>
      <Card>
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="text-xs text-muted uppercase font-medium">Team membership</p>
          {!onTeam && <Badge status="inactive" label="Not on team" />}
        </div>
        <p className="text-sm text-muted mb-3">
          {onTeam
            ? 'Leaving the team removes you from team and technician lists, so jobs can\'t be assigned to you. You keep your login.'
            : 'You are not on the team. Rejoin to show in team and technician lists again.'}
        </p>
        {onTeam
          ? <Button variant="danger" onClick={() => setLeaveConfirm(true)} className="w-full">Leave team</Button>
          : <Button onClick={() => setOnTeam(true)} className="w-full">Rejoin team</Button>}
      </Card>

      <Modal isOpen={leaveConfirm} onClose={() => setLeaveConfirm(false)} title="Leave the team?">
        <p className="text-sm text-ink mb-4">You will no longer show as a team member or technician, and jobs can't be assigned to you. Your login, email, password and access stay the same. You can rejoin at any time.</p>
        <div className="flex gap-2 justify-end">
          <Button variant="outlined" onClick={() => setLeaveConfirm(false)}>Cancel</Button>
          <Button variant="danger" onClick={() => setOnTeam(false)}>Leave team</Button>
        </div>
      </Modal>
    </div>
  );
}
