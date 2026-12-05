// Tabs of the Phone hub that mirror Android PhoneScreen (ui/phone/PhoneScreens.kt):
// CallLogTab, CsrStatsTab, NumbersTab. Field names follow what backend/routes/phone.js
// actually returns (cl.* + cust_first/cust_last; COUNT columns arrive as strings).
import { useEffect, useState, useCallback } from 'react';
import { PhoneIncoming, PhoneOutgoing, PhoneMissed, MessageSquare, Send, Phone as PhoneIcon, Smartphone, BarChart3 } from 'lucide-react';
import { Card, Button, LoadingSpinner, EmptyState, Badge } from '../../components/ui';
import { formatPhone } from '../../lib/api';
import { phoneExtraApi, phoneErrorMessage, num, formatDuration, formatWhen, dial } from '../../lib/api-phone-extra';

const fullName = (first, last) => [first, last].filter(Boolean).join(' ').trim();

// ── Call Log (Android CallLogTab) ─────────────────────────────────────────
export function CallLogTab({ calls, loading }) {
  if (loading) return <LoadingSpinner />;
  if ((calls || []).length === 0) {
    return <EmptyState icon={PhoneIcon} title="No calls yet" description="Call logs will appear here." />;
  }
  return (
    <div className="space-y-2">
      {(calls || []).map((call, i) => {
        const type = call.type || '';
        const isSms = type.startsWith('sms');
        const isInbound = type.includes('inbound');
        const missed = call.status === 'no-answer';
        const color = missed ? '#DC2626'
          : isSms && isInbound ? '#7C3AED'
          : isSms ? '#2D6FC2'
          : isInbound ? '#16A34A'
          : '#2D6FC2';
        const Icon = isSms && isInbound ? MessageSquare
          : isSms ? Send
          : missed ? PhoneMissed
          : isInbound ? PhoneIncoming
          : PhoneOutgoing;
        const name = fullName(call.cust_first, call.cust_last) || formatPhone(call.from_number) || 'Unknown';
        const duration = num(call.duration_sec);
        const number = call.from_number;
        return (
          <Card key={call.id || i}>
            <div className="flex items-center gap-3">
              <Icon size={22} style={{ color }} className="flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-ink truncate">{name}</p>
                <div className="flex flex-wrap gap-x-2 text-xs">
                  {call.source_tag && <span className="text-blue">{call.source_tag}</span>}
                  {duration !== null && <span className="text-muted">{formatDuration(duration)}</span>}
                  {call.disposition && <span className="text-[#16A34A]">{call.disposition}</span>}
                </div>
                {call.created_at && <p className="text-xs text-muted">{formatWhen(call.created_at)}</p>}
              </div>
              {number && (
                <Button variant="outlined" onClick={() => dial(number)} aria-label="Call back" className="flex-shrink-0">
                  <PhoneIcon size={18} className="text-pearl-brass" />
                  <span className="hidden sm:inline">Call back</span>
                </Button>
              )}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

// ── CSR Stats (Android CsrStatsTab). Server: GET /phone/csr-stats, owner/admin/manager only.
export function CsrStatsTab({ active }) {
  const [stats, setStats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [forbidden, setForbidden] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setForbidden(false);
    try {
      const res = await phoneExtraApi.getCsrStats();
      setStats(res.data?.stats || []);
    } catch (err) {
      if (err?.response?.status === 403) setForbidden(true);
      else setError(phoneErrorMessage(err, 'Could not load CSR stats'));
    } finally {
      setLoading(false);
    }
  }, []);

  // Android reloads CSR stats each time the tab is selected.
  useEffect(() => { if (active) load(); }, [active, load]);

  if (loading) return <LoadingSpinner />;
  if (forbidden) {
    return <EmptyState icon={BarChart3} title="Managers only" description="CSR stats are visible to owners, admins and managers." />;
  }
  if (error) {
    return (
      <EmptyState icon={BarChart3} title="Could not load CSR stats" description={error}
        action={<Button variant="outlined" onClick={load}>Try again</Button>} />
    );
  }
  if ((stats || []).length === 0) {
    return <EmptyState icon={BarChart3} title="No CSR stats yet" description="Call stats for the last 30 days will appear here." />;
  }
  return (
    <div className="space-y-2">
      {(stats || []).map((csr, i) => {
        const name = fullName(csr.first_name, csr.last_name) || 'Unknown';
        const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
        const color = /^#[0-9a-f]{3,8}$/i.test(csr.color || '') ? csr.color : '#2D6FC2';
        const rate = num(csr.booking_rate_pct);
        return (
          <Card key={csr.id || i}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-semibold flex-shrink-0"
                style={{ backgroundColor: color }}>
                {initials}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-ink truncate">{name}</p>
                <p className="text-xs text-muted">
                  {num(csr.total_calls) || 0} calls &middot; {num(csr.booked_calls) || 0} booked
                </p>
              </div>
              {rate !== null && (
                <div className="text-right flex-shrink-0">
                  <p className="font-bold text-[#16A34A]">{Math.round(rate)}%</p>
                  <p className="text-[11px] text-muted">booking rate</p>
                </div>
              )}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

// ── Numbers (Android NumbersTab) ──────────────────────────────────────────
export function NumbersTab({ numbers, loading }) {
  if (loading) return <LoadingSpinner />;
  if ((numbers || []).length === 0) {
    return <EmptyState icon={Smartphone} title="No phone numbers configured" />;
  }
  return (
    <div className="space-y-2">
      {(numbers || []).map((n, i) => (
        <Card key={n.id || i}>
          <div className="flex items-center gap-3">
            <Smartphone size={26} className="text-blue flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-ink truncate">{formatPhone(n.number) || n.number}</p>
              <p className="text-xs text-muted truncate">{n.friendly_name || n.type}</p>
              {n.source_tag && <p className="text-[11px] text-blue">Source: {n.source_tag}</p>}
            </div>
            {n.active === false
              ? <Badge status="inactive" label="Inactive" />
              : <Badge status="active" label="Active" />}
          </div>
        </Card>
      ))}
    </div>
  );
}
