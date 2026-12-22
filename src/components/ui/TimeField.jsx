// David 2026-12-22: every schedule time (New Job, Edit, Job Details) is picked in 15-minute steps
// (00, 15, 30, 45), never any minute. Drop-in for <input type="time">: value "HH:mm" or "",
// onChange receives { target: { value } }. A saved time that is not on a quarter hour (older jobs)
// still shows as its own choice, so opening a job never changes its time. Same list as Android
// ui/common/QuarterTime.kt.
export const QUARTER_TIMES = Array.from({ length: 96 }, (_, i) => {
  const h = Math.floor(i / 4), m = (i % 4) * 15;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
});

export function timeLabel(hhmm) {
  const [h, m] = String(hhmm || '').split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return '';
  const ap = h < 12 ? 'AM' : 'PM';
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${ap}`;
}

// "HH:mm" -> minutes after midnight (null when empty).
export const timeMinutes = (hhmm) => {
  const [h, m] = String(hhmm || '').split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
};

export default function TimeField({ value, onChange, className = '', placeholder = 'Select time', disabled = false, name, testId, 'aria-label': ariaLabel }) {
  const v = value ? String(value).slice(0, 5) : '';
  const options = v && !QUARTER_TIMES.includes(v) ? [...QUARTER_TIMES, v].sort() : QUARTER_TIMES;
  return (
    <select value={v} disabled={disabled} name={name} data-testid={testId} aria-label={ariaLabel}
      onChange={e => onChange?.({ target: { value: e.target.value, name } })}
      className={className}>
      <option value="">{placeholder}</option>
      {options.map(t => <option key={t} value={t}>{timeLabel(t)}</option>)}
    </select>
  );
}
