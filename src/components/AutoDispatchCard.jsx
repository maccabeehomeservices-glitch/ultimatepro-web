// David's 84 (2026-12-13): Ailot "Auto dispatch" card (much simpler than Uleadz "Joby").
// One screen: on/off, which jobs, who gets offered (one drag-to-order list of team members,
// roster techs and partner companies, each with an optional service area), how to offer,
// wait per person, optional skip-busy, and a plain one-line summary at the top.
// Saved by PUT /company/auto-dispatch. Same card on Android (AilotScreen).
import { useEffect, useMemo, useState } from 'react'
import { ArrowUp, ArrowDown, GripVertical, X } from 'lucide-react'
import api, { companyApi } from '../lib/api'
import { Card, Button, Input, Toggle, Select } from './ui'
import { useSnackbar } from './ui/Snackbar'
import CityAutocomplete from './CityAutocomplete'

const TAG = { team: 'Team member', roster: 'Roster tech', partner: 'Partner' }
const ORDER = { team: 0, roster: 1, partner: 2 }
const MODES = [['in_order', 'In order'], ['closest', 'Closest first'], ['everyone', 'Everyone at once']]

export function summaryLine(s, names, companyName) {
  if (!s?.enabled) return 'Auto dispatch is off. New jobs wait on the board for you.'
  const list = (s.people || []).map(p => names[p.type + p.id]).filter(Boolean)
  if (!list.length) return 'Add the people who should get offers.'
  const who = s.mode === 'everyone' ? `go to ${joinNames(list)} at once (first to accept wins)`
    : s.mode === 'closest' ? `go to the closest of ${joinNames(list)}, then the next closest`
      : `go to ${list.join(', then ')}`
  const which = s.which_jobs === 'sources' ? `New ${companyName ? companyName + ' ' : ''}jobs from the chosen sources` : `New ${companyName ? companyName + ' ' : ''}jobs`
  return `${which} ${who}, ${s.wait_minutes} minutes each. If nobody takes it, you get a text.`
}
function joinNames(a) { return a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] }

export default function AutoDispatchCard({ companyName = '' }) {
  const { showSnack } = useSnackbar()
  const [s, setS] = useState(null)
  const [team, setTeam] = useState([])
  const [roster, setRoster] = useState([])
  const [partners, setPartners] = useState([])
  const [sources, setSources] = useState([])
  const [saving, setSaving] = useState(false)
  const [drag, setDrag] = useState(null)
  const [areaFor, setAreaFor] = useState(null)   // index being edited

  useEffect(() => {
    api.get('/company/auto-dispatch').then(r => setS(r.data)).catch(() => setS({ enabled: false, which_jobs: 'all', source_ids: [], people: [], mode: 'in_order', wait_minutes: 5, skip_busy: null }))
    api.get('/users').then(r => setTeam((r.data || []).filter(u => u.is_active !== false && u.on_team !== false))).catch(() => {})
    api.get('/roster-techs').then(r => setRoster(Array.isArray(r.data) ? r.data : [])).catch(() => {})
    api.get('/network/connections/active-simple').then(r => setPartners(r.data?.connections || r.data || [])).catch(() => {})
    api.get('/sources/contacts').then(r => setSources(Array.isArray(r.data) ? r.data : [])).catch(() => {})
  }, [])

  const names = useMemo(() => {
    const m = {}
    team.forEach(u => { m['team' + u.id] = `${u.first_name || ''} ${u.last_name || ''}`.trim() })
    roster.forEach(r => { m['roster' + r.id] = r.name })
    partners.forEach(p => { const id = p.partner_id || p.company_id || p.id; m['partner' + id] = p.partner_name || p.name || p.company_name })
    return m
  }, [team, roster, partners])

  if (!s) return null
  const set = (patch) => setS(x => ({ ...x, ...patch }))
  const people = s.people || []
  const inList = (type, id) => people.some(p => p.type === type && p.id === id)
  const addable = [
    ...team.map(u => ({ type: 'team', id: u.id })),
    ...roster.map(r => ({ type: 'roster', id: r.id })),
    ...partners.map(p => ({ type: 'partner', id: p.partner_id || p.company_id || p.id })),
  ].filter(x => names[x.type + x.id] && !inList(x.type, x.id))

  function move(from, to) {
    if (to < 0 || to >= people.length || from === to) return
    const next = [...people]; const [it] = next.splice(from, 1); next.splice(to, 0, it); set({ people: next })
  }
  function addAllDefault() {   // default order: team members, then roster techs, then partners
    set({ people: [...people, ...addable].sort((a, b) => ORDER[a.type] - ORDER[b.type]).map(p => ({ area: null, ...p })) })
  }
  async function save() {
    setSaving(true)
    try { const r = await api.put('/company/auto-dispatch', s); setS(r.data); showSnack('Auto dispatch saved', 'success') }
    catch (e) { showSnack(e?.response?.data?.error || 'Could not save', 'error') }
    finally { setSaving(false) }
  }
  const editArea = areaFor != null ? people[areaFor] : null
  const setArea = (area) => set({ people: people.map((p, i) => i === areaFor ? { ...p, area } : p) })

  return (
    <Card className="mb-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-ink">Auto dispatch</p>
          <p className="text-sm text-ink mt-1">{summaryLine(s, names, companyName)}</p>
        </div>
        <Toggle checked={!!s.enabled} onChange={() => set({ enabled: !s.enabled })} />
      </div>

      <div className="mt-4 space-y-4">
        <div>
          <p className="text-[12px] font-medium text-muted mb-1">Which jobs</p>
          <div className="grid grid-cols-2 gap-2">
            {[['all', 'All new jobs'], ['sources', 'Only chosen sources']].map(([v, l]) => (
              <Button key={v} variant={s.which_jobs === v ? 'primary' : 'outlined'} onClick={() => set({ which_jobs: v })}>{s.which_jobs === v ? '✓ ' : ''}{l}</Button>
            ))}
          </div>
          {s.which_jobs === 'sources' && (
            <div className="mt-2 space-y-1">
              {sources.map(src => (
                <label key={src.id} className="flex items-center justify-between min-h-[44px]">
                  <span className="text-sm text-ink">{src.name}</span>
                  <Toggle checked={(s.source_ids || []).includes(src.id)} onChange={() => set({ source_ids: (s.source_ids || []).includes(src.id) ? s.source_ids.filter(x => x !== src.id) : [...(s.source_ids || []), src.id] })} />
                </label>
              ))}
            </div>
          )}
          <p className="text-xs text-muted mt-1">Spam and test sources are always skipped. Hand-made jobs use "Auto dispatch" in the tech picker.</p>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <p className="text-[12px] font-medium text-muted">Who gets offered, in this order</p>
            <Button variant="outlined" onClick={() => set({ people: [...people].sort((a, b) => (names[a.type + a.id] || '').localeCompare(names[b.type + b.id] || '')) })}>Sort by name</Button>
          </div>
          <div className="rounded-xl border border-hairline divide-y divide-hairline">
            {people.length === 0 && <p className="text-sm text-muted p-3">Nobody yet.</p>}
            {people.map((p, i) => (
              <div key={p.type + p.id} draggable onDragStart={() => setDrag(i)} onDragOver={e => e.preventDefault()} onDrop={() => { move(drag, i); setDrag(null) }}
                className="flex items-center gap-2 px-2 py-2">
                <GripVertical size={16} className="text-muted cursor-grab" aria-hidden />
                <span className="text-xs text-muted w-5">{i + 1}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-ink truncate">{names[p.type + p.id] || 'Removed'}</p>
                  <p className="text-xs text-muted truncate">{TAG[p.type]} · {p.area ? (p.area.cities ? p.area.cities.join(', ') : `${p.area.zip} + ${p.area.radius_miles} mi`) : 'Everywhere'}</p>
                </div>
                <Button variant="outlined" onClick={() => setAreaFor(i)}>Area</Button>
                <Button variant="outlined" aria-label="Move up" onClick={() => move(i, i - 1)}><ArrowUp size={16} /></Button>
                <Button variant="outlined" aria-label="Move down" onClick={() => move(i, i + 1)}><ArrowDown size={16} /></Button>
                <Button variant="outlined" aria-label="Remove" onClick={() => set({ people: people.filter((_, k) => k !== i) })}><X size={16} /></Button>
              </div>
            ))}
          </div>
          {addable.length > 0 && (
            <div className="flex gap-2 mt-2">
              <div className="flex-1">
                <Select value="" onChange={e => { const [type, id] = e.target.value.split(':'); if (id) set({ people: [...people, { type, id, area: null }] }) }}
                  options={[{ value: '', label: 'Add someone' }, ...addable.map(x => ({ value: `${x.type}:${x.id}`, label: `${names[x.type + x.id]} (${TAG[x.type]})` }))]} />
              </div>
              <Button variant="outlined" onClick={addAllDefault}>Add everyone</Button>
            </div>
          )}
        </div>

        <div>
          <p className="text-[12px] font-medium text-muted mb-1">How to offer</p>
          <div className="grid grid-cols-3 gap-2">
            {MODES.map(([v, l]) => <Button key={v} variant={s.mode === v ? 'primary' : 'outlined'} onClick={() => set({ mode: v })}>{s.mode === v ? '✓ ' : ''}{l}</Button>)}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Input label="Minutes to answer (each)" type="number" value={String(s.wait_minutes ?? 5)} onChange={e => set({ wait_minutes: Number(e.target.value) || 5 })} />
          <Input label="Skip people with this many open jobs today (optional)" type="number" value={s.skip_busy == null ? '' : String(s.skip_busy)} onChange={e => set({ skip_busy: e.target.value === '' ? null : Number(e.target.value) })} />
        </div>
        <p className="text-xs text-muted">A reject moves on at once. Gives up after {(s.wait_minutes || 5) * Math.max(1, people.length)} minutes, then you get a text and the job stays on the board marked "Nobody accepted".</p>

        <Button className="w-full" loading={saving} onClick={save}>Save</Button>
      </div>

      {editArea && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center" onClick={() => setAreaFor(null)}>
          <div className="bg-card w-full md:max-w-md rounded-t-2xl md:rounded-2xl p-4 space-y-3" onClick={e => e.stopPropagation()}>
            <p className="font-semibold text-ink">Service area: {names[editArea.type + editArea.id]}</p>
            <div className="grid grid-cols-3 gap-2">
              <Button variant={!editArea.area ? 'primary' : 'outlined'} onClick={() => setArea(null)}>{!editArea.area ? '✓ ' : ''}Everywhere</Button>
              <Button variant={editArea.area?.cities ? 'primary' : 'outlined'} onClick={() => setArea({ cities: editArea.area?.cities || [] })}>{editArea.area?.cities ? '✓ ' : ''}Cities</Button>
              <Button variant={editArea.area?.zip !== undefined && !editArea.area?.cities ? 'primary' : 'outlined'} onClick={() => setArea({ zip: editArea.area?.zip || '', radius_miles: editArea.area?.radius_miles || 15 })}>{editArea.area?.zip !== undefined && !editArea.area?.cities ? '✓ ' : ''}Zip + miles</Button>
            </div>
            {editArea.area?.cities && (
              <>
                <CityAutocomplete onPick={({ city }) => setArea({ cities: [...new Set([...(editArea.area.cities || []), city])] })} />
                <div className="flex flex-wrap gap-2">
                  {editArea.area.cities.map(c => <Button key={c} variant="outlined" onClick={() => setArea({ cities: editArea.area.cities.filter(x => x !== c) })}>{c} <X size={14} /></Button>)}
                </div>
              </>
            )}
            {editArea.area && !editArea.area.cities && (
              <div className="grid grid-cols-2 gap-2">
                <Input label="Zip code" value={editArea.area.zip || ''} onChange={e => setArea({ ...editArea.area, zip: e.target.value.replace(/\D/g, '').slice(0, 5), lat: null, lng: null })} />
                <Input label="Miles around it" type="number" value={String(editArea.area.radius_miles || '')} onChange={e => setArea({ ...editArea.area, radius_miles: Number(e.target.value) || 0 })} />
              </div>
            )}
            <Button className="w-full" onClick={() => setAreaFor(null)}>Done</Button>
          </div>
        </div>
      )}
    </Card>
  )
}
