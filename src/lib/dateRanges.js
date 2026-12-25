// Smart date-range helpers for the Jobs dashboard.
// Mirror of android/.../JobScreens.kt dateBoundsFor() / sortFor() / humanizeScheduled().
// Returns local-naive ISO strings (yyyy-MM-ddTHH:mm:ss) — matches Android format
// so the backend's TIMESTAMPTZ comparison treats them as wall-clock local time.
import { formatInTimeZone } from 'date-fns-tz';

const HUMANIZE_DEFAULT_TZ = 'America/New_York';

const isoDate = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

/** Returns [from, to] ISO 8601 bounds for the named range. Monday-Sunday week boundary. */
export function dateBoundsFor(range, customFrom = null, customTo = null) {
  const now = new Date();
  switch (range) {
    case 'today': {
      const d = isoDate(now);
      return [`${d}T00:00:00`, `${d}T23:59:59`];
    }
    case 'yesterday': {
      const y = new Date(now); y.setDate(now.getDate() - 1);
      const d = isoDate(y);
      return [`${d}T00:00:00`, `${d}T23:59:59`];
    }
    case 'this_week': {
      // Monday-Sunday — JS Sunday=0, Monday=1, ..., Saturday=6
      const dow = now.getDay();
      const daysToMon = (dow + 6) % 7; // 0 if Mon, 6 if Sun
      const mon = new Date(now); mon.setDate(now.getDate() - daysToMon);
      const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
      return [`${isoDate(mon)}T00:00:00`, `${isoDate(sun)}T23:59:59`];
    }
    case 'last_week': {
      const dow = now.getDay();
      const daysToMon = (dow + 6) % 7;
      const mon = new Date(now); mon.setDate(now.getDate() - daysToMon - 7);
      const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
      return [`${isoDate(mon)}T00:00:00`, `${isoDate(sun)}T23:59:59`];
    }
    case 'this_month': {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      const last  = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return [`${isoDate(first)}T00:00:00`, `${isoDate(last)}T23:59:59`];
    }
    case 'last_30d': {
      const start = new Date(now); start.setDate(now.getDate() - 30);
      return [`${isoDate(start)}T00:00:00`, `${isoDate(now)}T23:59:59`];
    }
    case 'custom':
      return [
        customFrom ? `${customFrom}T00:00:00` : null,
        customTo   ? `${customTo}T23:59:59`   : null,
      ];
    case 'all':
    default:
      return [null, null];
  }
}

/** Returns "upcoming" or "recent" based on whether the range is past-only. */
export function sortFor(range, customTo) {
  if (range === 'yesterday' || range === 'last_week') return 'recent';
  if (range === 'custom') {
    const today = isoDate(new Date());
    return customTo && customTo < today ? 'recent' : 'upcoming';
  }
  return 'upcoming';
}

/** Humanize a scheduled timestamp in the job's zone: null → "Unscheduled", today → "Today, 2:00 PM EDT".
 *  `zone` is the job's effective_timezone (falls back to ET). The displayed TIME is rendered in
 *  that zone with a zone label; the Today/Tomorrow day bucket stays viewer-local (separate item). */
export function humanizeScheduled(iso, zone, endIso) {
  if (!iso) return 'Unscheduled';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'Unscheduled';
  const tz = zone || HUMANIZE_DEFAULT_TZ;

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const sched = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const daysDiff = Math.round((sched - today) / (1000 * 60 * 60 * 24));

  // P2.19: arrival window — when a distinct end is present, render "8:00 AM – 10:00 AM".
  let time = formatInTimeZone(d, tz, 'h:mm a zzz');
  if (endIso) {
    const e = new Date(endIso);
    if (!isNaN(e.getTime()) && e.getTime() !== d.getTime()) {
      time = `${formatInTimeZone(d, tz, 'h:mm a')} – ${formatInTimeZone(e, tz, 'h:mm a zzz')}`;
    }
  }
  if (daysDiff === 0) return `Today, ${time}`;
  if (daysDiff === 1) return `Tomorrow, ${time}`;
  if (daysDiff >= -6 && daysDiff <= 6) {
    return `${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} · ${time}`;
  }
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · ${time}`;
}

/** The date line of a job in the list: the day the job sits on (server activity_date), so the two never
 *  disagree (David 2026-12-25). Its appointment while that is the same day; else the day of its status
 *  ("Dec 25", next to Completed). With no scheduled date, an open job shows the day it was made. */
export function scheduleText(job) {
  const day = (iso, f = 'yyyy-MM-dd') => formatInTimeZone(new Date(iso), job.effective_timezone || HUMANIZE_DEFAULT_TZ, f);
  const moved = !['unscheduled', 'scheduled'].includes(job.status) && job.activity_date;
  if (moved && !(job.scheduled_start && day(job.scheduled_start) === day(moved))) return day(moved, 'MMM d');
  if (job.scheduled_start || !job.created_at) return humanizeScheduled(job.scheduled_start, job.effective_timezone, job.scheduled_end);
  return `Created ${day(job.created_at, 'MMM d')}`;
}

export const DATE_CHIPS = [
  { id: 'today',      label: 'Today' },
  { id: 'yesterday',  label: 'Yesterday' },
  { id: 'this_week',  label: 'This Week' },
  { id: 'last_week',  label: 'Last Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_30d',   label: 'Last 30d' },
  { id: 'custom',     label: 'Custom' },
  { id: 'all',        label: 'All' },
];

export const STATUS_OPTIONS = [
  { id: 'unscheduled', label: 'Unscheduled' },
  { id: 'scheduled',   label: 'Scheduled' },
  { id: 'en_route',    label: 'En Route' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'holding',     label: 'Holding' },
  { id: 'follow_up',   label: 'Follow-up' },
  { id: 'completed',   label: 'Completed' },
  { id: 'cancelled',   label: 'Cancelled' },
  { id: 'deleted',     label: 'Deleted' },
];
