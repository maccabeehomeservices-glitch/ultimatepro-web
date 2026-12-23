// David 2026-12-23: the close date field (Complete Job, Manual close, Change close date).
export function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export default function CloseDateField({ value, onChange }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-ink mb-1" htmlFor="close-date">Close date</label>
      <input id="close-date" type="date" value={value || ''} max={todayLocal()} data-testid="close-date"
        onChange={e => onChange(e.target.value)}
        className="w-full border border-hairline rounded-xl px-4 py-3 text-base min-h-[44px] focus:outline-none focus:ring-2 focus:ring-blue" />
    </div>
  );
}
