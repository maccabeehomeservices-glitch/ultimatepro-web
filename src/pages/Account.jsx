// David 2026-12-11 (his 78 / QA#126): everyone (technicians included, owner included) can
// edit their own team details and remove themselves from the team, or rejoin, without
// being locked out. The login (email, password, role, access) is separate and stays.
// 2026-12-24: change your own password and email here.
// Same as Android More > My Account.
import { useEffect, useState } from 'react';
import api from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { Card, Button, Input, Modal, Badge } from '../components/ui';
import CompanySwitcher from '../components/CompanySwitcher';
import ProtectionCard from '../components/ProtectionCard';
import { authApi } from '../lib/api';
import { setToken } from '../lib/auth';
import { clearTyped } from '../lib/unsaved';
import { useSnackbar } from '../components/ui/Snackbar';

// Only the person changes their own password and email (David 2026-12-24). One login: the change
// counts in every company they are in.
function SignInCard({ email }) {
  const [open, setOpen] = useState(null);          // 'password' | 'email'
  const [f, setF] = useState({ current: '', next: '', again: '', email: '', code: '' });
  const [sent, setSent] = useState(null);          // changing the email in several companies: a texted code
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const set = k => e => setF(p => ({ ...p, [k]: e.target.value }));
  const show = what => { setOpen(what); setError(''); setDone(''); setSent(null); setF({ current: '', next: '', again: '', email: '', code: '' }); };

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (open === 'password' && f.next.length < 8) { setError('The new password must be at least 8 characters'); return; }
    if (open === 'password' && f.next !== f.again) { setError('The two new passwords are not the same'); return; }
    setBusy(true);
    try {
      if (open === 'password') {
        const { token, refresh_token } = (await authApi.changePassword(f.current, f.next)).data;
        if (refresh_token) localStorage.setItem('up_refresh_token', refresh_token);
        if (token) setToken(token);
        setDone('Your password was changed. Use it the next time you sign in.');
      } else {
        const r = (await authApi.changeEmail(f.email.trim(), f.current, sent ? f.code : undefined)).data;
        if (r.need_code) { setSent(r); return; }
        setDone(r.message);
      }
      clearTyped();
      setOpen(null);
    } catch (err) { setError(err?.response?.data?.error || 'Could not save. Please try again.'); }
    finally { setBusy(false); }
  }

  return (
    <Card className="mb-4">
      <p className="text-xs text-muted uppercase font-medium mb-3">Sign-in</p>
      <p className="text-sm text-ink break-words mb-1">{email}</p>
      <p className="text-xs text-muted mb-3">Only you can change your email and password.</p>
      {done && <p role="status" className="text-sm text-green-700 dark:text-green-400 mb-3">{done}</p>}
      <div className="flex gap-2 flex-wrap">
        <Button variant="outlined" className="flex-1" onClick={() => show('password')}>Change password</Button>
        <Button variant="outlined" className="flex-1" onClick={() => show('email')}>Change email</Button>
      </div>
      <Modal isOpen={!!open} onClose={() => setOpen(null)} title={open === 'email' ? 'Change email' : 'Change password'}>
        <form onSubmit={submit} className="space-y-3">
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          {open === 'email' && <Input label="New email" type="email" value={f.email} onChange={set('email')} autoComplete="email" disabled={!!sent} required />}
          <Input label="Current password" type="password" value={f.current} onChange={set('current')} autoComplete="current-password" required />
          {open === 'password' && <Input label="New password" type="password" value={f.next} onChange={set('next')} autoComplete="new-password" required />}
          {open === 'password' && <Input label="New password again" type="password" value={f.again} onChange={set('again')} autoComplete="new-password" required />}
          {sent && <p className="text-sm text-muted">To protect your companies we texted a code to {sent.hint}.</p>}
          {sent?.test_code && <p className="text-sm text-ink">Test site: no text is sent. The code is {sent.test_code}.</p>}
          {sent && <Input label="Code" inputMode="numeric" autoComplete="one-time-code" value={f.code} onChange={set('code')} required />}
          {open === 'email' && <p className="text-xs text-muted">We send a link to the new address. Your email changes when you open it.</p>}
          <div className="flex gap-2 justify-end pt-1">
            <Button type="button" variant="outlined" onClick={() => setOpen(null)}>Cancel</Button>
            <Button type="submit" loading={busy} disabled={busy}>{open === 'email' ? (sent ? 'Confirm' : 'Send link') : 'Change password'}</Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}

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
      <CompanySwitcher className="mb-3" />
      <h1 className="text-xl font-bold text-ink mb-4">My Account</h1>
      <Card className="mb-4">
        <p className="text-xs text-muted uppercase font-medium mb-3">My details</p>
        <div className="space-y-3">
          <Input label="First name *" value={form.first_name} onChange={e => setForm(f => ({ ...f, first_name: e.target.value }))} />
          <Input label="Last name" value={form.last_name} onChange={e => setForm(f => ({ ...f, last_name: e.target.value }))} />
          <Input label="Phone" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
          <Button loading={saving} onClick={save} className="w-full">Save</Button>
        </div>
      </Card>
      <SignInCard email={me?.email || user?.email} />
      <ProtectionCard />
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
