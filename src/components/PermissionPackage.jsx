// Permissions build (David, 2026-12-13): one role package shown as 10 sections, each with a
// short summary; tap a section to adjust its access level and its on/off switches.
// The model (sections, levels, switches, packages) comes from GET /users/permission-schema,
// the same authority Android uses.
import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import Toggle from './ui/Toggle'

export const SECTION_LABELS = {
  jobs: 'Jobs',
  customers: 'Customers',
  estimates_invoices: 'Estimates and invoices',
  payments_refunds: 'Payments and refunds',
  pricebook: 'Price book',
  accounting_earnings: 'Accounting and pay',
  reports: 'Reports',
  job_sources_commissions: 'Job sources',
  team_settings: 'Team and settings',
  partners: 'Partners',
}
export const LEVEL_LABELS = { none: 'None', view: 'View', edit_self: 'Own only', full: 'All' }

// Full package (every section + every switch) for a role, with overrides applied.
export function resolvePackage(schema, role, overrides = {}) {
  const tpl = schema?.role_templates?.[role] || {}
  const out = { toggles: {} }
  ;(schema?.sections || []).forEach(s => { out[s] = overrides?.[s] ?? tpl[s] ?? 'none' })
  ;(schema?.toggles || []).forEach(t => { out.toggles[t.key] = (overrides?.toggles?.[t.key] ?? tpl.toggles?.[t.key] ?? false) === true })
  return out
}

// Only what differs from the role package (what the server stores). null when nothing differs.
export function diffPackage(schema, role, pkg) {
  const tpl = schema?.role_templates?.[role] || {}
  const out = {}
  ;(schema?.sections || []).forEach(s => { if (pkg[s] && pkg[s] !== tpl[s]) out[s] = pkg[s] })
  const t = {}
  ;(schema?.toggles || []).forEach(({ key }) => {
    if (typeof pkg.toggles?.[key] === 'boolean' && pkg.toggles[key] !== (tpl.toggles?.[key] === true)) t[key] = pkg.toggles[key]
  })
  if (Object.keys(t).length) out.toggles = t
  return Object.keys(out).length ? out : null
}

export default function PermissionPackage({ schema, value, onChange, disabled = false }) {
  const [open, setOpen] = useState(null)
  if (!schema) return null
  const sections = schema.ui_sections || [...(schema.sections || []), 'partners']
  const togglesFor = (s) => (schema.toggles || []).filter(t => t.section === s)

  function summary(s) {
    const ts = togglesFor(s)
    const on = ts.filter(t => value.toggles?.[t.key]).length
    if (s === 'partners') return on === 0 ? 'Off' : ts.filter(t => value.toggles?.[t.key]).map(t => t.label.split(' ')[0]).join(', ')
    const lvl = LEVEL_LABELS[value[s]] || value[s]
    return ts.length ? `${lvl} · ${on} of ${ts.length} on` : lvl
  }

  return (
    <div className="rounded-xl border border-hairline divide-y divide-hairline">
      {sections.map(s => {
        const isOpen = open === s
        const ts = togglesFor(s)
        return (
          <div key={s}>
            <button type="button" onClick={() => setOpen(isOpen ? null : s)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 min-h-[44px] text-left">
              <span className="text-sm font-medium text-ink">{SECTION_LABELS[s] || s}</span>
              <span className="flex items-center gap-1 text-xs text-muted">
                {summary(s)}
                {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </span>
            </button>
            {isOpen && (
              <div className="px-3 pb-3 space-y-3">
                {s !== 'partners' && (
                  <div className="grid grid-cols-4 gap-1">
                    {(schema.levels || []).map(level => {
                      const active = value[s] === level
                      return (
                        <button key={level} type="button" disabled={disabled}
                          onClick={() => onChange({ ...value, [s]: level })}
                          className={`text-xs px-1 py-2 rounded-lg border min-h-[44px] ${active ? 'bg-blue text-white border-blue font-semibold' : 'bg-card text-ink border-hairline hover:bg-background'}`}>
                          {LEVEL_LABELS[level] || level}
                        </button>
                      )
                    })}
                  </div>
                )}
                {ts.map(t => (
                  <div key={t.key} className="flex items-center justify-between gap-3 min-h-[44px]">
                    <span className="text-sm text-ink">{t.label}</span>
                    <Toggle checked={!!value.toggles?.[t.key]} disabled={disabled}
                      onChange={() => onChange({ ...value, toggles: { ...value.toggles, [t.key]: !value.toggles?.[t.key] } })} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
