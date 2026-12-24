import { useState, useEffect } from 'react'
import api, { usersApi } from '../../lib/api'
import { useNavigate } from 'react-router-dom'
import Modal from '../../components/ui/Modal'
import { Button, Badge, Input, Toggle } from '../../components/ui'
import { useAuth } from '../../hooks/useAuth'
import PermissionPackage, { resolvePackage, diffPackage } from '../../components/PermissionPackage'
import { PayFields, payFormFrom, payPayload } from '../../components/TechPaySettingsModal'
import { payrollApi } from '../../lib/api'
import { reminderLine } from '../../lib/techReminder'
import { clearTyped } from '../../lib/unsaved'

// Permissions build (David, 2026-12-13): Add opens a role list; picking a role opens that role's
// setup screen with its package pre-filled (summary per section, tap to adjust), pay, map color,
// a login invite, and "Save as new role". Changing any switch on a person marks him Custom.
// Same flow and screens as Android (TeamMembersScreen.kt).
const ROLE_ORDER = ['admin', 'manager', 'dispatcher', 'billing', 'technician']
const FALLBACK_LABELS = { owner: 'Owner', admin: 'Admin', manager: 'Office manager', dispatcher: 'Dispatcher', billing: 'Billing', technician: 'Team technician' }
const MAP_COLORS = ['#1565C0', '#2E7D32', '#C62828', '#6A1B9A', '#EF6C00', '#00838F', '#AD1457', '#5D4037']
const EMPTY = { first_name: '', last_name: '', email: '', phone: '', role: 'technician', password: '', send_invite: true,
  color: '#1565C0', commission_pct: '', hourly_rate: '', custom_role_id: null, role_name: '' }

export default function UserManagement() {
  const navigate = useNavigate()
  const { can, canDo, user: me } = useAuth()
  // One profile per person: pay setup lives on the same screen, saved through the pay route.
  const canPay = can('accounting_earnings', 'full') && canDo('adjust_pay')
  const [payForm, setPayForm] = useState(null)
  const [payLoaded, setPayLoaded] = useState(null)
  const [methods, setMethods] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [picker, setPicker] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const closeForm = () => { setShowForm(false); clearTyped() }   // cancelled: nothing left to save
  const [mode, setMode] = useState('person')          // person | newrole
  const [editingUser, setEditingUser] = useState(null)
  const [techMin, setTechMin] = useState(0)
  const [showDelete, setShowDelete] = useState(null)
  const [saving, setSaving] = useState(false)
  const [snack, setSnack] = useState(null)
  const [formError, setFormError] = useState('')   // shown inside the form, next to Save
  const [form, setForm] = useState(EMPTY)
  const [schema, setSchema] = useState(null)
  const [pkg, setPkg] = useState(null)
  const [saveAsName, setSaveAsName] = useState(null)   // null = closed, string = naming a new role

  const labels = schema?.role_labels || FALLBACK_LABELS
  const customRoles = schema?.custom_roles || []

  async function fetchUsers() {
    try {
      // QA#126: include people who removed themselves from the team, so they can be seen and rejoin.
      const r = await api.get('/users', { params: { include_off_team: true } })
      setUsers(r.data || [])
    } catch { }
    finally { setLoading(false) }
  }
  async function fetchSchema() {
    try { setSchema((await usersApi.getPermissionSchema()).data) } catch { }
  }
  useEffect(() => { fetchUsers(); fetchSchema(); api.get('/settings/tech-reminder').then(r => setTechMin(Number(r.data?.tech_reminder_minutes || 0))).catch(() => {}) }, [])

  function roleLabel(u) {
    if (u.role === 'owner') return labels.owner
    if (u.custom_role_name) return u.custom_role_name
    const custom = (u.permissions && Object.keys(u.permissions).length > 0) || (u.permission_toggles && Object.keys(u.permission_toggles).length > 0)
    return `${labels[u.role] || u.role}${custom ? ' (Custom)' : ''}`
  }

  // Role list → setup screen
  function startWith(role, customRole = null) {
    setPicker(false)
    if (role === 'roster') { navigate('/settings/technicians?new=1'); return }
    setEditingUser(null)
    setMode(role === 'newrole' ? 'newrole' : 'person')
    const base = customRole?.base_role || (role === 'newrole' ? 'technician' : role)
    setForm({ ...EMPTY, role: base, custom_role_id: customRole?.id || null })
    setPkg(resolvePackage(schema, base, customRole?.permissions || {}))
    setFormError('')
    setShowForm(true)
  }

  function openEdit(user) {
    setEditingUser(user)
    setFormError('')
    setMode('person')
    setForm({
      ...EMPTY,
      first_name: user.first_name || '', last_name: user.last_name || '',
      email: user.email || '', phone: user.phone || '',
      role: user.role || 'technician', send_invite: false,
      color: user.color || '#1565C0',
      commission_pct: user.commission_pct ?? '', hourly_rate: user.hourly_rate ?? '',
      custom_role_id: user.custom_role_id || null,
    })
    // Sections and switches come back in separate fields (see backend wireUserRow).
    setPkg(resolvePackage(schema, user.role || 'technician', { ...(user.permissions || {}), ...(user.permission_toggles ? { toggles: user.permission_toggles } : {}) }))
    setPayForm(null); setPayLoaded(null)
    if (canPay) {
      payrollApi.getTechSettings(user.id).then(r => { const f = payFormFrom(r.data || {}); setPayForm(f); setPayLoaded(JSON.stringify(f)) }).catch(() => {})
      api.get('/company/payment-methods').then(r => setMethods((r.data?.methods || []).filter(m => m.enabled !== false))).catch(() => {})
    }
    setShowForm(true)
  }

  // Changing the base role re-fills the package; changing a switch by hand makes it Custom.
  function changeRole(role) {
    setForm(p => ({ ...p, role, custom_role_id: null }))
    setPkg(resolvePackage(schema, role))
  }
  function changePkg(next) {
    setPkg(next)
    setForm(p => ({ ...p, custom_role_id: null }))
  }

  async function saveRole(name) {
    const n = String(name || '').trim()
    if (!n) { setFormError('Give the role a name'); return null }
    const r = await api.post('/users/custom-roles', { name: n, base_role: form.role, permissions: diffPackage(schema, form.role, pkg) || {} })
    await fetchSchema()
    return r.data
  }

  async function handleSave() {
    setSaving(true)
    setFormError('')
    try {
      if (mode === 'newrole') {
        const role = await saveRole(form.role_name)
        if (role) { setSnack({ msg: `Role "${role.name}" saved`, type: 'success' }); setShowForm(false) }
        return
      }
      const diff = diffPackage(schema, form.role, pkg)
      // QA#95: an edit with no overrides sends {} (back to the package); a new person sends null.
      const permissions = diff || (editingUser ? {} : null)
      // New person: the quick commission/hourly fields. Edit: the full pay setup below (pay route).
      const pay = editingUser ? {} : {
        ...(form.commission_pct !== '' ? { commission_pct: Number(form.commission_pct) } : {}),
        ...(form.hourly_rate !== '' ? { hourly_rate: Number(form.hourly_rate) } : {}),
      }
      if (editingUser) {
        await api.put(`/users/${editingUser.id}`, {
          first_name: form.first_name, last_name: form.last_name, phone: form.phone,
          // QA#126: the owner row is editable by the owner; its role and package are not.
          ...(editingUser.role !== 'owner' ? { role: form.role, permissions, custom_role_id: form.custom_role_id } : {}),
          color: form.color, ...pay,
        })
        if (canPay && payForm && JSON.stringify(payForm) !== payLoaded) {
          try { await payrollApi.updateTechSettings(editingUser.id, payPayload(payForm)) }
          catch (e) { setFormError('Details saved, but pay setup failed: ' + (e.response?.data?.error || 'error')); fetchUsers(); return }
        }
        setSnack({ msg: 'Saved', type: 'success' })
      } else {
        if (!form.send_invite && !form.password) {
          setFormError('Set a password or send a login invite')
          return
        }
        const r = await api.post('/users', {
          first_name: form.first_name, last_name: form.last_name, email: form.email, phone: form.phone,
          role: form.role, permissions, custom_role_id: form.custom_role_id, color: form.color, ...pay,
          ...(form.send_invite ? { send_invite: true } : { password: form.password }),
        })
        const failed = form.send_invite && r.data?.invite_sent === false
        setSnack({ msg: failed ? 'Added, but the invite email failed. Use Resend invite.' : form.send_invite ? 'Added. The invite was sent.' : 'Added. If they already sign in to UltimatePro, they got an invite by email and keep their own password.', type: failed ? 'error' : 'success' })
      }
      setShowForm(false)
      fetchUsers()
    } catch (err) {
      setFormError(err.response?.data?.error || (err.response ? 'Could not save' : 'Cannot reach the server. Check your connection and try again.'))
    } finally {
      setSaving(false)
    }
  }

  async function resendInvite(u) {
    try {
      const r = await api.post(`/users/${u.id}/invite`)
      setSnack({ msg: r.data?.invite_sent ? 'Invite sent' : 'The invite email failed', type: r.data?.invite_sent ? 'success' : 'error' })
      fetchUsers()
    } catch (err) { setSnack({ msg: err.response?.data?.error || 'Could not send the invite', type: 'error' }) }
  }

  // David 2026-12-24: only the person changes their password; the company can send the link for it.
  async function sendResetLink(u) {
    setFormError('')
    try {
      const r = await api.post(`/users/${u.id}/reset-link`)
      if (r.data?.sent) setSnack({ msg: `Reset link sent to ${u.email}`, type: 'success' })
      else setFormError('The email could not be sent. Please try again.')
    } catch (err) { setFormError(err.response?.data?.error || 'Could not send the link') }
  }

  // Locked out after a password reset, without their phone: they read the number from their screen.
  const [confirmThem, setConfirmThem] = useState(null)      // { u, number, error, busy }
  async function sendConfirm(e) {
    e.preventDefault()
    const { u, number } = confirmThem
    setConfirmThem(c => ({ ...c, busy: true, error: '' }))
    try {
      await api.post(`/users/${u.id}/confirm-person`, { number })
      setConfirmThem(null)
      setSnack({ msg: 'Confirmed. Your company opens on their device by itself.', type: 'success' })
    } catch (err) { setConfirmThem(c => c && ({ ...c, busy: false, error: err.response?.data?.error || 'Could not confirm' })) }
  }

  async function deleteRole(cr) {
    try { await api.delete(`/users/custom-roles/${cr.id}`); await fetchSchema(); setSnack({ msg: 'Role deleted', type: 'success' }) }
    catch (err) { setSnack({ msg: err.response?.data?.error || 'Could not delete the role', type: 'error' }) }
  }

  async function handleDelete() {
    try {
      await api.delete(`/users/${showDelete.id}`)
      setShowDelete(null)
      setSnack({ msg: 'User deactivated', type: 'success' })
      fetchUsers()
    } catch (err) {
      setSnack({
        msg: err.response?.data?.error || 'Failed to deactivate',
        type: 'error'
      })
    }
  }

  // QA#126 (David's 78): anyone can remove THEMSELVES from the team, or rejoin. The login stays.
  const [leaveConfirm, setLeaveConfirm] = useState(false)
  async function setOnTeam(onTeam) {
    try {
      await api.put('/auth/me/team', { on_team: onTeam })
      setLeaveConfirm(false)
      setSnack({ msg: onTeam ? 'You are back on the team' : 'You were removed from the team. Your login still works.', type: 'success' })
      fetchUsers()
    } catch (err) {
      setSnack({ msg: err.response?.data?.error || 'Could not update your team membership', type: 'error' })
    }
  }

  async function handleReactivate(user) {
    try {
      await usersApi.reactivate(user.id)
      setSnack({ msg: 'User reactivated', type: 'success' })
      fetchUsers()
    } catch (err) {
      setSnack({
        msg: err.response?.data?.error || 'Failed to reactivate',
        type: 'error'
      })
    }
  }

  // Matches Android's role palette (TeamMembersScreen.kt roleColor).
  const roleColors = {
    owner: 'bg-purple-100 text-purple-700',
    admin: 'bg-blue-100 text-blue-700',
    manager: 'bg-green-100 text-green-700',
    technician: 'bg-amber-100 text-amber-700',
    dispatcher: 'bg-indigo-100 text-indigo-700',
    billing: 'bg-teal-100 text-teal-700',
  }

  if (loading) return (
    <div className="flex justify-center py-20">
      <div className="animate-spin w-8 h-8 border-4 border-blue border-t-transparent rounded-full" />
    </div>
  )

  return (
    <div className="max-w-2xl mx-auto p-4 pb-24">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/settings')}
            className="text-muted hover:text-ink text-2xl min-h-[44px] min-w-[44px] flex items-center justify-center">
            ←
          </button>
          <h1 className="text-xl font-bold text-ink">Team Members</h1>
        </div>
        {canDo('invite_team') && (
        <Button onClick={() => setPicker(true)}>
          + Add
        </Button>
        )}
      </div>

      <div className="space-y-3">
        {users.map(u => (
          <div key={u.id} className={`bg-card rounded-2xl shadow-sm border border-hairline p-4 flex items-center gap-4 ${u.is_active === false ? 'opacity-60' : ''}`}>
            <div className="w-10 h-10 rounded-full bg-blue flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
              {(u.first_name?.[0] || '?').toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-ink truncate flex items-center gap-2">
                <span className="truncate">{`${u.first_name || ''} ${u.last_name || ''}`.trim() || '—'}</span>
                {u.is_active === false && (
                  <Badge status="inactive" label="Inactive" className="flex-shrink-0" />
                )}
                {u.invite_pending && <Badge status="pending" label="Not signed in yet" className="flex-shrink-0" />}
                {u.on_team === false && (
                  <Badge status="inactive" label="Not on team" className="flex-shrink-0" />
                )}
                {me?.id === u.id && <span className="text-xs text-muted flex-shrink-0">(you)</span>}
              </div>
              <div className="text-sm text-muted truncate">
                {u.email}{u.phone ? ` · ${u.phone}` : ''}
              </div>
            </div>
            <span className={`px-2 py-1 rounded-full text-xs font-medium ${roleColors[u.role] || roleColors.technician}`}>
              {roleLabel(u)}
            </span>
            {u.invite_pending && canDo('invite_team') && (
              <Button variant="outlined" onClick={() => resendInvite(u)}>Resend invite</Button>
            )}
            {/* QA#126: your own row (owner included) has Edit and Leave / Rejoin team. */}
            {me?.id === u.id && (
              <>
                <button onClick={() => openEdit(u)} title="Edit my details"
                  className="text-muted hover:text-blue px-2 min-h-[44px] min-w-[44px] flex items-center justify-center">
                  ✏️
                </button>
                {u.on_team === false
                  ? <Button variant="outlined" onClick={() => setOnTeam(true)}>Rejoin team</Button>
                  : <Button variant="outlined" onClick={() => setLeaveConfirm(true)}>Leave team</Button>}
              </>
            )}
            {u.role !== 'owner' && me?.id !== u.id && canDo('invite_team') && (
              u.is_active === false ? (
                <button onClick={() => handleReactivate(u)} title="Reactivate"
                  className="text-muted hover:text-blue px-2 min-h-[44px] min-w-[44px] flex items-center justify-center">
                  ♻️
                </button>
              ) : (
                <>
                  <button onClick={() => openEdit(u)}
                    className="text-muted hover:text-blue px-2 min-h-[44px] min-w-[44px] flex items-center justify-center">
                    ✏️
                  </button>
                  <button onClick={() => setShowDelete(u)}
                    className="text-muted hover:text-red-600 px-2 min-h-[44px] min-w-[44px] flex items-center justify-center">
                    🗑
                  </button>
                </>
              )
            )}
          </div>
        ))}
        {users.length === 0 && (
          <div className="text-center py-12 text-muted">No team members yet</div>
        )}
      </div>

      {/* Leave team (QA#126) */}
      <Modal isOpen={leaveConfirm} onClose={() => setLeaveConfirm(false)} title="Leave the team?">
        <p className="text-sm text-ink mb-4">You will no longer show as a team member or technician, and jobs can't be assigned to you. Your login, email, password and access stay the same. You can rejoin at any time.</p>
        <div className="flex gap-2 justify-end">
          <Button variant="outlined" onClick={() => setLeaveConfirm(false)}>Cancel</Button>
          <Button variant="danger" onClick={() => setOnTeam(false)}>Leave team</Button>
        </div>
      </Modal>

      {/* Add: role list */}
      <Modal isOpen={picker} onClose={() => setPicker(false)} title="Add a person">
        <div className="space-y-2">
          {ROLE_ORDER.map(r => (
            <Button key={r} variant="outlined" className="w-full justify-between" onClick={() => startWith(r)}>
              <span>{labels[r] || r}</span><span className="text-xs text-muted">Login</span>
            </Button>
          ))}
          <Button variant="outlined" className="w-full justify-between" onClick={() => startWith('roster')}>
            <span>Roster technician</span><span className="text-xs text-muted">No login, jobs by text</span>
          </Button>
          {customRoles.length > 0 && <p className="text-xs font-semibold text-muted pt-2">Saved roles</p>}
          {customRoles.map(cr => (
            <div key={cr.id} className="flex gap-2">
              <Button variant="outlined" className="flex-1 justify-between" onClick={() => startWith(cr.base_role, cr)}>
                <span>{cr.name}</span><span className="text-xs text-muted">{labels[cr.base_role] || cr.base_role}</span>
              </Button>
              <Button variant="ghost" onClick={() => deleteRole(cr)} aria-label={`Delete role ${cr.name}`}>Delete</Button>
            </div>
          ))}
          <Button className="w-full" onClick={() => startWith('newrole')}>New role</Button>
        </div>
      </Modal>

      {/* Role setup screen */}
      <Modal isOpen={showForm} onClose={closeForm}
        title={mode === 'newrole' ? 'New role' : editingUser ? `Edit ${editingUser.first_name || ''}`.trim() : `New ${customRoles.find(c => c.id === form.custom_role_id)?.name || labels[form.role] || ''}`}>
        <div className="space-y-4">
          {mode === 'newrole' ? (
            <>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Role name *</label>
                <input className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                  value={form.role_name} onChange={e => setForm(p => ({ ...p, role_name: e.target.value }))} placeholder="Senior tech" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Start from</label>
                <select className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                  value={form.role} onChange={e => changeRole(e.target.value)}>
                  {ROLE_ORDER.map(r => <option key={r} value={r}>{labels[r] || r}</option>)}
                </select>
              </div>
            </>
          ) : (
            <>
              <div className="flex gap-3">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-ink mb-1">First name *</label>
                  <input className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                    value={form.first_name} onChange={e => setForm(p => ({ ...p, first_name: e.target.value }))} placeholder="First" />
                </div>
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-ink mb-1">Last name *</label>
                  <input className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                    value={form.last_name} onChange={e => setForm(p => ({ ...p, last_name: e.target.value }))} placeholder="Last" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">{editingUser ? 'Email' : 'Email *'}</label>
                {editingUser ? (
                  <>
                    <p className="text-base text-ink break-words">{editingUser.email}</p>
                    <p className="text-xs text-muted mt-0.5">Their own sign-in. Only they can change their email and password, in My Account.</p>
                    {me?.id !== editingUser.id && !editingUser.invite_pending && editingUser.is_active !== false && canDo('invite_team') && (
                      <div className="flex gap-2 flex-wrap mt-2">
                        <Button variant="outlined" onClick={() => sendResetLink(editingUser)}>Send password reset link</Button>
                        <Button variant="outlined" onClick={() => setConfirmThem({ u: editingUser, number: '' })}>Confirm it is them</Button>
                      </div>
                    )}
                  </>
                ) : <input type="email" className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                  value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder="email@company.com" />}
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Phone</label>
                <input type="tel" className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                  value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="(757) 555-0100" />
              </div>
              {editingUser?.role !== 'owner' && (
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Role</label>
                  <select className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                    value={form.role} onChange={e => changeRole(e.target.value)}>
                    {ROLE_ORDER.map(r => <option key={r} value={r}>{labels[r] || r}</option>)}
                  </select>
                  {!form.custom_role_id && pkg && diffPackage(schema, form.role, pkg) && (
                    <p className="text-xs text-muted mt-1">Custom: changed from the {labels[form.role]} package.</p>
                  )}
                </div>
              )}
            </>
          )}

          {editingUser?.role === 'owner' ? (
            <div className="rounded-xl border border-hairline px-4 py-3 text-sm text-ink">Owner has every permission. It cannot be changed.</div>
          ) : pkg && (
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Permissions (tap a section to adjust)</label>
              <PermissionPackage schema={schema} value={pkg} onChange={changePkg} role={form.role}
                workerType={mode === 'person' && editingUser ? (payForm?.worker_type || editingUser?.worker_type || null) : null} />
              {mode === 'person' && (
                saveAsName === null
                  ? <Button variant="outlined" className="w-full mt-2" onClick={() => setSaveAsName('')}>Save as new role</Button>
                  : <div className="flex gap-2 mt-2">
                      <input className="flex-1 border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                        value={saveAsName} onChange={e => setSaveAsName(e.target.value)} placeholder="Role name, e.g. Senior tech" />
                      <Button onClick={async () => { try { const r = await saveRole(saveAsName); if (r) { setForm(p => ({ ...p, custom_role_id: r.id })); setSaveAsName(null); setSnack({ msg: `Role "${r.name}" saved`, type: 'success' }) } } catch (e) { setFormError(e.response?.data?.error || 'Could not save the role') } }}>Save role</Button>
                    </div>
              )}
            </div>
          )}

          {mode === 'person' && editingUser && canPay && payForm && (
            <div className="rounded-xl border border-hairline p-3 space-y-4">
              <p className="text-sm font-semibold text-ink">Pay setup</p>
              <PayFields form={payForm} setForm={setPayForm} />
              {methods.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-ink mb-1">Card fee for this person</p>
                  <p className="text-xs text-muted mb-2">Leave blank to use the company fee. A number here replaces the company fee for this person only. It comes off before the commission when Card fees is on.</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 items-end gap-2">
                    {methods.filter(m => m.fee_allowed !== false).map(m => (
                      <label key={m.key} className="block">
                        <span className="text-xs text-muted">{m.label || m.key} % (company {Number(m.fee_pct || 0)}%)</span>
                        <input type="number" inputMode="decimal" min="0" max="20" step="0.01"
                          aria-label={`${m.label || m.key} fee % for this person`}
                          placeholder="Company fee"
                          value={payForm.fee_overrides?.[m.key] ?? ''}
                          onChange={e => { const v = e.target.value; setPayForm(f => ({ ...f, fee_overrides: { ...(f.fee_overrides || {}), [m.key]: v } })) }}
                          className="w-full border border-hairline rounded-xl px-3 py-2 min-h-[44px] text-base focus:outline-none focus:ring-2 focus:ring-blue" />
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {mode === 'person' && (
            <>
              {!editingUser && <div className="flex gap-3">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-ink mb-1">Commission %</label>
                  <input type="number" inputMode="decimal" className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                    value={form.commission_pct} onChange={e => setForm(p => ({ ...p, commission_pct: e.target.value }))} placeholder="0" />
                </div>
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-ink mb-1">Hourly rate $</label>
                  <input type="number" inputMode="decimal" className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                    value={form.hourly_rate} onChange={e => setForm(p => ({ ...p, hourly_rate: e.target.value }))} placeholder="0" />
                </div>
              </div>}
              {editingUser && editingUser.reminder_channels && (
                <div data-testid="reminder-channels" className="text-sm text-ink">
                  <span className="font-semibold">Reminder before each job: </span>
                  {reminderLine(techMin, ['push', 'email', 'text'].filter(k => editingUser.reminder_channels[k]).map(k => k === 'push' ? 'Push' : k === 'email' ? 'Email' : 'Text').join(', '))}
                  <p className="text-xs text-muted mt-0.5">Change the time in Settings &gt; Notifications. Each person picks Push, Email or Text in their own Notifications.</p>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Map color</label>
                <div className="flex flex-wrap gap-2">
                  {MAP_COLORS.map(c => (
                    <button key={c} type="button" aria-label={`Color ${c}`} onClick={() => setForm(p => ({ ...p, color: c }))}
                      className={`w-11 h-11 rounded-full border-2 ${form.color === c ? 'border-ink' : 'border-hairline'}`} style={{ background: c }} />
                  ))}
                </div>
              </div>
              {!editingUser && (
                <div className="flex items-center justify-between min-h-[44px]">
                  <span className="text-sm text-ink">Email a login invite</span>
                  <Toggle checked={form.send_invite} onChange={() => setForm(p => ({ ...p, send_invite: !p.send_invite }))} />
                </div>
              )}
              {!editingUser && !form.send_invite && (
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">First password *</label>
                  <input type="password" className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                    value={form.password} onChange={e => setForm(p => ({ ...p, password: e.target.value }))}
                    placeholder="At least 8 characters" />
                  <p className="text-xs text-muted mt-1">Only for a brand-new sign-in. After that, only they can change it.</p>
                </div>
              )}
            </>
          )}

          {formError && <p role="alert" data-testid="form-error" className="rounded-xl border border-red-300 bg-red-50 text-red-700 px-4 py-3 text-sm">{formError}</p>}
          <div className="flex gap-3 pt-2">
            <Button variant="outlined" className="flex-1" onClick={closeForm}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving} className="flex-1">
              {saving ? 'Saving...' : mode === 'newrole' ? 'Save role' : editingUser ? 'Save' : 'Add'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!confirmThem} onClose={() => setConfirmThem(null)} title="Confirm it is them">
        {confirmThem && (
          <form onSubmit={sendConfirm} className="space-y-3">
            <p className="text-sm text-ink">For someone who reset their password and has no phone for the code. Speak with {confirmThem.u.first_name} yourself, in person or on a number you know, and ask for the number on their screen. It opens only your company for them.</p>
            {confirmThem.error && <p role="alert" className="text-sm text-red-600">{confirmThem.error}</p>}
            <Input label="Number on their screen" inputMode="numeric" value={confirmThem.number} onChange={e => setConfirmThem(c => ({ ...c, number: e.target.value }))} required />
            <div className="flex gap-2 justify-end">
              <Button type="button" variant="outlined" onClick={() => setConfirmThem(null)}>Cancel</Button>
              <Button type="submit" loading={confirmThem.busy} disabled={confirmThem.busy}>Yes, it is them</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <Modal
        isOpen={!!showDelete}
        onClose={() => setShowDelete(null)}
        title="Deactivate Team Member"
      >
        <p className="text-ink mb-6">
          Deactivate <strong>{`${showDelete?.first_name || ''} ${showDelete?.last_name || ''}`.trim()}</strong>? They lose app access. You can reactivate them later.
        </p>
        <div className="flex gap-3">
          <button onClick={() => setShowDelete(null)}
            className="flex-1 py-3 border border-hairline rounded-xl font-semibold text-ink min-h-[44px]">
            Cancel
          </button>
          <Button onClick={handleDelete} variant="danger" className="flex-1">
            Deactivate
          </Button>
        </div>
      </Modal>

      {snack && (
        <div
          className={`fixed bottom-20 left-1/2 -translate-x-1/2 px-6 py-3 rounded-xl shadow-lg text-white text-sm z-50 ${snack.type === 'success' ? 'bg-green-600' : 'bg-red-600'}`}
          onClick={() => setSnack(null)}
        >
          {snack.msg}
        </div>
      )}
    </div>
  )
}
