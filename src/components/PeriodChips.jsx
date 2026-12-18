// The one period chip row (David 2026-12-18): Today, This Week, Last Week, This Month,
// Last Month, YTD, Custom (date pickers). Shared by Reports, Payroll, RosterReport,
// TeamReport and SourceReport. Bounds come from lib/reportPeriods.js.
import DateField from './ui/DateField';
import { PERIOD_CHIPS } from '../lib/reportPeriods';

export default function PeriodChips({ value, onChange, custom, onCustomChange, chips = PERIOD_CHIPS, range, testId = 'period-chips' }) {
  return (
    <div>
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" data-testid={testId}>
        {(chips || []).map(({ id, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors min-h-[44px] flex-shrink-0 ${
              value === id ? 'bg-blue text-white' : 'bg-card text-ink border border-hairline'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {value === 'custom' && onCustomChange && (
        <div className="flex gap-3 mt-3">
          <div className="flex-1">
            <label className="block text-xs font-medium text-muted mb-1">From</label>
            <DateField value={custom?.from || ''} onChange={(e) => onCustomChange({ ...(custom || {}), from: e.target.value })}
              className="w-full rounded-xl border border-hairline px-3 py-2 text-base min-h-[44px]" />
          </div>
          <div className="flex-1">
            <label className="block text-xs font-medium text-muted mb-1">To</label>
            <DateField value={custom?.to || ''} onChange={(e) => onCustomChange({ ...(custom || {}), to: e.target.value })}
              className="w-full rounded-xl border border-hairline px-3 py-2 text-base min-h-[44px]" />
          </div>
        </div>
      )}
      {range?.from && range?.to && <p className="text-xs text-muted mt-2">{range.from} to {range.to}</p>}
    </div>
  );
}
