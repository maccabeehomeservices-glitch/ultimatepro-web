// Web twin of Android LiveQueueScreen (ui/phone/PhoneScreens.kt), Android route
// "phone/queue". Reached from the Live Queue action in the Phone hub header.
// Server: GET /phone/live-queue (read only).
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { PhoneCall, PhoneForwarded, Timer, CircleCheck } from 'lucide-react';
import { UpBack, UpRefresh } from '../../components/ui/icons';
import { Card, Button, LoadingSpinner, EmptyState, Badge } from '../../components/ui';
import { formatPhone } from '../../lib/api';
import { phoneExtraApi, phoneErrorMessage, num, formatDuration } from '../../lib/api-phone-extra';

const join = (a, b) => [a, b].filter(Boolean).join(' ').trim();

export default function LiveQueue() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await phoneExtraApi.getLiveQueue();
      setData(res.data || null);
    } catch (err) {
      setError(phoneErrorMessage(err, 'Could not load the live queue'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const stats = data?.stats || {};
  const calls = data?.active_calls || [];
  const avgWait = num(stats.avg_wait_sec);

  return (
    <div className="p-4 max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2 min-w-0">
          <Button variant="outlined" onClick={() => navigate(-1)} aria-label="Back">
            <UpBack size={18} className="text-pearl-brass" />
          </Button>
          <h1 className="text-xl font-bold text-ink truncate">Live Call Queue</h1>
        </div>
        <Button variant="outlined" onClick={load} loading={loading} aria-label="Refresh">
          {!loading && <UpRefresh size={18} className="text-pearl-brass" />}
          <span className="hidden sm:inline">Refresh</span>
        </Button>
      </div>

      {loading && !data ? <LoadingSpinner /> : error && !data ? (
        <EmptyState icon={PhoneCall} title="Could not load the live queue" description={error}
          action={<Button variant="outlined" onClick={load}>Try again</Button>} />
      ) : (
        <div className="space-y-3">
          <Card className="!bg-[#2D6FC2]/10">
            <div className="grid grid-cols-3 text-center">
              <div>
                <p className="text-[22px] font-bold text-blue">{num(stats.calls_active) || 0}</p>
                <p className="text-[11px] text-muted inline-flex items-center gap-1"><PhoneCall size={13} /> Active</p>
              </div>
              <div>
                <p className="text-[22px] font-bold text-[#F97316]">{num(stats.calls_ringing) || 0}</p>
                <p className="text-[11px] text-muted inline-flex items-center gap-1"><PhoneForwarded size={13} /> Ringing</p>
              </div>
              <div>
                <p className="text-[22px] font-bold text-muted">{avgWait !== null ? formatDuration(avgWait) : '0s'}</p>
                <p className="text-[11px] text-muted inline-flex items-center gap-1"><Timer size={13} /> Avg Wait</p>
              </div>
            </div>
          </Card>

          {(calls || []).length > 0 ? (
            <>
              <p className="font-bold text-ink px-1">Active Calls</p>
              {(calls || []).map((call, i) => {
                const isActive = call.status === 'in-progress';
                const color = isActive ? '#16A34A' : '#F97316';
                const Icon = isActive ? PhoneCall : PhoneForwarded;
                const name = join(call.cust_first, call.cust_last) || formatPhone(call.from_number) || 'Unknown';
                const agent = join(call.csr_first, call.csr_last) || 'Unassigned';
                return (
                  <Card key={call.id || i}>
                    <div className="flex items-center gap-3">
                      <Icon size={22} style={{ color }} className="flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-ink truncate">{name}</p>
                        <p className="text-xs text-muted">{formatPhone(call.from_number)}</p>
                        {call.line_name && <p className="text-[11px] text-blue">{call.line_name}</p>}
                      </div>
                      <div className="text-right flex-shrink-0">
                        {/* Badge colors: 'active' = green, 'partial' = orange (Android Green / Orange). */}
                        <Badge status={isActive ? 'active' : 'partial'} label={isActive ? 'In Progress' : 'Ringing'} />
                        <p className="text-xs text-muted mt-1">{formatDuration(call.seconds_elapsed)}</p>
                        <p className="text-[11px] text-muted">{agent}</p>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </>
          ) : (
            <Card className="!bg-[#16A34A]/10">
              <div className="flex items-center gap-3">
                <CircleCheck size={22} className="text-[#16A34A]" />
                <p className="font-semibold text-[#16A34A]">No active calls right now</p>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
