// One period chip list for every report screen (David 2026-12-18, Uleadz style):
// Today, This Week, Last Week, This Month, Last Month, YTD, Custom.
// Weeks run Monday to Sunday. This Week = this Monday to today, Last Week = last Monday to
// last Sunday, This Month = the 1st to today, Last Month = the whole last month, YTD = Jan 1
// to today. Returns 'yyyy-MM-dd' strings so the backend's ::date casting treats the bounds as
// inclusive calendar days. Same list on Android (REPORT_CHIPS / reportPeriod in ReportsScreen.kt).
// Used by Reports, Payroll, RosterReport, TeamReport, SourceReport and the /rr page.

import { format } from 'date-fns';

const fmtDate = (d) => format(d, 'yyyy-MM-dd');

// opts.fullWeek: This Week ends on Sunday instead of today (the /rr page's billing week).
export function buildPeriods(now = new Date(), opts = {}) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayIdx = (today.getDay() + 6) % 7;   // 0 = Monday
  const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - dayIdx);
  const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6);
  const lastWeekStart = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() - 7);
  const lastWeekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() - 1);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const lastMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const lastMonthEnd = new Date(today.getFullYear(), today.getMonth(), 0);
  const yearStart = new Date(today.getFullYear(), 0, 1);

  return {
    today:      { from: fmtDate(today),          to: fmtDate(today) },
    yesterday:  { from: fmtDate(yesterday),      to: fmtDate(yesterday) },
    this_week:  { from: fmtDate(weekStart),      to: fmtDate(opts.fullWeek ? weekEnd : today) },
    last_week:  { from: fmtDate(lastWeekStart),  to: fmtDate(lastWeekEnd) },
    this_month: { from: fmtDate(monthStart),     to: fmtDate(today) },
    last_month: { from: fmtDate(lastMonthStart), to: fmtDate(lastMonthEnd) },
    ytd:        { from: fmtDate(yearStart),      to: fmtDate(today) },
  };
}

// The chips, in order. 'custom' carries no bounds: the screen shows date pickers.
export const PERIOD_CHIPS = [
  { id: 'today',      label: 'Today' },
  { id: 'this_week',  label: 'This Week' },
  { id: 'last_week',  label: 'Last Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'ytd',        label: 'YTD' },
  { id: 'custom',     label: 'Custom' },
];

export const periodChipLabel = (id) => (PERIOD_CHIPS.find((c) => c.id === id) || {}).label || 'Custom';

// Bounds for a chip (custom returns the given custom range).
export function periodFor(chipId, custom = null, now = new Date()) {
  if (chipId === 'custom') return custom || buildPeriods(now).this_month;
  return buildPeriods(now)[chipId] || buildPeriods(now).this_month;
}
