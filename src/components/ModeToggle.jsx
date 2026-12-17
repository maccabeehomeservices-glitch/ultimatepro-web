// David's 112 (2026-12-17 review): the Private / Company choice is a small two-option toggle
// in the app's style (same look as the Assign Technician tabs), sized to its labels, not full-width buttons. Each option keeps a 44px
// tap area; the visible pill is smaller. Android twin: ui/customers/CompanyLocations.kt ModeToggle.
export default function ModeToggle({ options, value, onChange, ariaLabel }) {
  return (
    <div role="tablist" aria-label={ariaLabel}
      className="inline-flex items-center gap-1 rounded-xl bg-background p-1">
      {(options || []).map(([k, label]) => {
        const on = value === k;
        return (
          <button key={k} type="button" role="tab" aria-selected={on} onClick={() => onChange(k)}
            className="min-h-[44px] -my-2 flex items-center focus:outline-none group">
            <span className={`px-3.5 py-1 rounded-lg text-sm transition-colors ${
              on ? 'bg-card text-blue shadow-sm font-semibold' : 'font-medium text-muted group-hover:text-ink'}`}>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
