import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Briefcase } from 'lucide-react';
import { UpBack, UpSend } from '../components/ui/icons';
import { reportsApi, formatMoney } from '../lib/api';
import { Card, LoadingSpinner, EmptyState, Avatar, Button, Input } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';
import SendReportModal from '../components/SendReportModal';
import { useAuth } from '../hooks/useAuth';
import ExportReportMenu from '../components/ExportReportMenu';
import { buildPeriods, PERIOD_CHIPS } from '../lib/reportPeriods';

// Source Settlement Statement (David's 102, group B).
// Per job: their ticket, payments and who collected each (Us / Source), card fees, the
// source's rate and share, what the source collected, and the balance:
//   + = we owe the source, - = the source owes us.
// Paid marks per job (tech_earnings.source_paid) and an all-time unpaid balance.
// Never shows the tech: this is the page the source gets by email or text.
// Same screen on Android (PayrollScreens SourceSettlement).

function KPI({ label, value, accent }) {
  return (
    <Card>
      <p className="text-xs text-muted uppercase">{label}</p>
      <p className="text-xl font-bold mt-1" style={{ color: accent || 'var(--color-ink)' }}>{value}</p>
    </Card>
  );
}

const RED = '#B4342B';
const GREEN = '#2C6E4A';

function direction(n) {
  if (Math.abs(n) < 0.005) return { text: 'Settled up', color: 'var(--color-ink)' };
  return n > 0 ? { text: 'We owe the source', color: RED } : { text: 'The source owes us', color: GREEN };
}

const PAY_LABEL = { card: 'Card', credit_card: 'Card', cash: 'Cash', check: 'Check', zelle: 'Zelle', venmo: 'Venmo', ach: 'ACH', scanpay: 'Card', payment_link: 'Card', other: 'Other' };

export default function SourceReport() {
  const { sourceId } = useParams();
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const { canDo } = useAuth();
  const canSettle = canDo('settle_sources') && canDo('see_source_rates');

  const periods = useMemo(() => buildPeriods(), []);
  const [chip, setChip] = useState('this_month');
  const [custom, setCustom] = useState({ from: periods.this_month.from, to: periods.this_month.to });
  const period = chip === 'custom' ? custom : (periods[chip] || periods.this_month);

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sendOpen, setSendOpen] = useState(false);
  const [picked, setPicked] = useState([]);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!period.from || !period.to) return undefined;
    let cancelled = false;
    setLoading(true);
    reportsApi.getSourceReportV2(sourceId, period)
      .then((data) => { if (!cancelled) { setReport(data); setPicked([]); } })
      .catch((err) => {
        if (!cancelled) { setReport(null); showSnack(err?.response?.data?.error || 'Failed to load report', 'error'); }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [sourceId, period.from, period.to, reload]);

  const actor = report?.actor || {};
  const summary = report?.summary || {};
  const jobs = report?.jobs || [];
  const allTime = report?.all_time_balance || null;
  const actorColor = actor.color || '#10B981';
  const periodBal = Number(summary.total_balance || 0);
  const dir = direction(periodBal);
  const allDir = direction(Number(allTime?.unpaid || 0));

  const settle = async (paid, ids) => {
    setSaving(true);
    try {
      const r = await reportsApi.settleSource(sourceId, ids?.length ? { job_ids: ids, paid } : { from: period.from, to: period.to, paid });
      showSnack(`${r.updated} job${r.updated === 1 ? '' : 's'} marked ${paid ? 'paid' : 'not paid'}`, 'success');
      setReload(x => x + 1);
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Could not save', 'error');
    } finally { setSaving(false); }
  };

  const toggle = (id) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const unpaidInPeriod = jobs.filter(j => !j.source_paid).length;

  return (
    <div className="p-4 max-w-5xl mx-auto">
      <Button variant="outlined" className="mb-3" onClick={() => navigate(-1)}>
        <UpBack size={16} />
        Back
      </Button>

      <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={actor.name || 'Source'} size="md" color={actorColor} />
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-ink truncate">{actor.name || 'Settlement Statement'}</h1>
            <p className="text-sm text-muted">Settlement Statement</p>
            {actor.company_name && actor.company_name !== actor.name && (
              <p className="text-xs text-muted">{actor.company_name}</p>
            )}
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <ExportReportMenu actorType="source" actorId={sourceId} period={period} />
          {canDo('settle_sources') && (
            <Button onClick={() => setSendOpen(true)}>
              <UpSend size={16} />
              Send Report
            </Button>
          )}
        </div>
      </div>

      <Card className="mb-4">
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {[...PERIOD_CHIPS, { id: 'custom', label: 'Custom' }].map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setChip(id)}
              className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors min-h-[36px] flex-shrink-0 ${
                chip === id ? 'bg-blue text-white' : 'bg-card text-ink border border-hairline'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {chip === 'custom' && (
          <div className="grid grid-cols-2 gap-2 mt-2">
            <Input label="From" type="date" value={custom.from} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} />
            <Input label="To" type="date" value={custom.to} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} />
          </div>
        )}
        <p className="text-xs text-muted mt-2">{period.from} to {period.to}</p>
      </Card>

      {loading ? (
        <LoadingSpinner />
      ) : !report ? (
        <EmptyState icon={Briefcase} title="Report unavailable" description="No data for this source in the selected period." />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
            <Card className="border-l-4" style={{ borderColor: dir.color }}>
              <p className="text-xs text-muted uppercase tracking-wide">This period</p>
              <p className="text-3xl font-bold mt-1" style={{ color: dir.color }}>{formatMoney(Math.abs(periodBal))}</p>
              <p className="text-sm mt-1" style={{ color: dir.color }}>{dir.text}</p>
              <p className="text-xs text-muted mt-1">Their share, minus what they collected, minus jobs already marked paid.</p>
            </Card>
            {allTime && (
              <Card className="border-l-4" style={{ borderColor: allDir.color }}>
                <p className="text-xs text-muted uppercase tracking-wide">All time, not settled</p>
                <p className="text-3xl font-bold mt-1" style={{ color: allDir.color }}>{formatMoney(Math.abs(Number(allTime.unpaid || 0)))}</p>
                <p className="text-sm mt-1" style={{ color: allDir.color }}>{allDir.text}</p>
                <p className="text-xs text-muted mt-1">{allTime.unsettled_jobs || 0} open job{allTime.unsettled_jobs === 1 ? '' : 's'} · {formatMoney(Math.abs(Number(allTime.paid || 0)))} settled so far</p>
              </Card>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-4">
            <KPI label="Jobs" value={summary.jobs_count || 0} />
            <KPI label="Revenue" value={formatMoney(summary.total_total_sale)} />
            <KPI label="Fees" value={formatMoney(summary.total_fees)} />
            <KPI label="Their Share" value={formatMoney(summary.total_source_earned)} accent={actorColor} />
            <KPI label="They Collected" value={formatMoney(summary.total_source_collected)} />
          </div>

          <div className="bg-card rounded-2xl shadow overflow-hidden mb-4">
            <div className="px-4 py-3 border-b border-hairline flex items-center justify-between gap-2 flex-wrap">
              <span className="font-semibold text-ink">Jobs ({jobs.length})</span>
              {canSettle && jobs.length > 0 && (
                <div className="flex gap-2 flex-wrap">
                  {picked.length > 0 ? (
                    <>
                      <Button size="sm" disabled={saving} onClick={() => settle(true, picked)}>Mark {picked.length} paid</Button>
                      <Button size="sm" variant="outlined" disabled={saving} onClick={() => settle(false, picked)}>Mark not paid</Button>
                    </>
                  ) : unpaidInPeriod > 0 && (
                    <Button size="sm" disabled={saving} onClick={() => settle(true)}>Mark all {unpaidInPeriod} paid</Button>
                  )}
                </div>
              )}
            </div>
            {jobs.length === 0 ? (
              <div className="px-4 py-6 text-center text-muted text-sm">No jobs in this period.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-background border-b border-hairline">
                      {canSettle && <th className="px-3 py-3" />}
                      {['Ticket', 'Their Ticket', 'Customer', 'Date', 'Total', 'Parts', 'Paid (who collected)', 'Fees', 'Rate', 'Their Share', 'They Collected', 'Balance', 'Settled'].map((h, i) => (
                        <th key={h} className={`${i >= 4 && h !== 'Paid (who collected)' && h !== 'Settled' ? 'text-right' : 'text-left'} px-3 py-3 text-xs font-semibold text-muted whitespace-nowrap`}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {jobs.map((j, i) => {
                      const bal = Number(j.balance || 0);
                      return (
                        <tr key={j.job_id || i} className="border-b border-hairline last:border-0">
                          {canSettle && (
                            <td className="px-3 py-2.5">
                              <input type="checkbox" aria-label={`Select ${j.ticket}`} checked={picked.includes(j.job_id)} onChange={() => toggle(j.job_id)} />
                            </td>
                          )}
                          <td className="px-3 py-2.5 font-mono text-xs text-ink whitespace-nowrap">{j.ticket || '-'}</td>
                          <td className="px-3 py-2.5 text-ink whitespace-nowrap">{j.source_ticket || '-'}</td>
                          <td className="px-3 py-2.5 text-ink">{j.customer_name || '-'}</td>
                          <td className="px-3 py-2.5 text-muted whitespace-nowrap">{j.date ? String(j.date).slice(0, 10) : '-'}</td>
                          <td className="px-3 py-2.5 text-right text-ink">{formatMoney(j.total_sale)}</td>
                          <td className="px-3 py-2.5 text-right text-ink">{formatMoney(j.parts)}</td>
                          <td className="px-3 py-2.5 text-ink">
                            {(j.payments || []).length === 0 ? <span className="text-muted">Not paid</span> : (j.payments || []).map((p, k) => (
                              <div key={k} className="whitespace-nowrap">
                                {PAY_LABEL[p.method] || p.method} {formatMoney(p.amount)} <span className="text-muted">({p.collected_by === 'source' ? 'Source' : 'Us'})</span>
                              </div>
                            ))}
                          </td>
                          <td className="px-3 py-2.5 text-right text-ink">{formatMoney(j.fees)}</td>
                          <td className="px-3 py-2.5 text-right text-ink">{Number(j.rate || 0).toFixed(1)}%</td>
                          <td className="px-3 py-2.5 text-right font-semibold" style={{ color: actorColor }}>{formatMoney(j.source_earned)}
                            {Number(j.source_parts) > 0 && <div className="text-xs font-normal text-muted whitespace-nowrap">+ {formatMoney(j.source_parts)} their parts / card fees back</div>}</td>
                          <td className="px-3 py-2.5 text-right text-ink">{formatMoney(j.source_collected)}</td>
                          <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap" style={{ color: direction(bal).color }}>
                            {bal < -0.004 ? '-' : ''}{formatMoney(Math.abs(bal))}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {j.source_paid ? <span style={{ color: GREEN }} className="font-medium">Paid</span> : <span className="text-muted">Open</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <p className="text-xs text-muted mb-4">Balance: a plus amount is what we owe the source; a minus amount is what the source owes us.</p>
        </>
      )}

      <SendReportModal
        isOpen={sendOpen}
        onClose={() => setSendOpen(false)}
        actorType="source"
        actorId={sourceId}
        actorName={actor.name || 'Source'}
        defaultEmail={actor.email}
        defaultPhone={actor.phone}
        period={period}
      />
    </div>
  );
}
