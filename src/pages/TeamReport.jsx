import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { UpBack, UpSend, UpCard } from '../components/ui/icons';
import api, { reportsApi, formatMoney } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import Modal from '../components/ui/Modal';
import { Card, LoadingSpinner, EmptyState, Avatar, Button } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';
import SendReportModal from '../components/SendReportModal';
import ExportReportMenu from '../components/ExportReportMenu';
import TechBalanceSheet from '../components/TechBalanceSheet';
import { buildPeriods } from '../lib/reportPeriods';
import PeriodChips from '../components/PeriodChips';
import { RosterLinkButton, PendingZelleCard, CarriedCard } from '../components/RosterPayPanel';

function CompRow({ label, value, bold = false }) {
  return (
    <div
      className={`flex justify-between py-1.5 text-sm ${
        bold ? 'text-base font-bold text-blue' : 'text-ink'
      }`}
    >
      <span>{label}</span>
      <span>${Number(value || 0).toFixed(2)}</span>
    </div>
  );
}

function CompensationSummary({ summary, bonuses, deductions, allTime }) {
  const periodProfit = Number(summary?.total_tech_profit || 0);
  const bonusTotal = (bonuses || []).reduce(
    (s, b) => s + Number(b.amount || 0),
    0
  );
  const deductionTotal = (deductions || []).reduce(
    (s, d) => s + Number(d.amount || 0),
    0
  );
  const netPay = periodProfit + bonusTotal - deductionTotal;

  return (
    <div className="space-y-4 mb-4">
      <div className="bg-card rounded-2xl shadow p-4 border-l-4 border-blue">
        <h3 className="font-semibold text-blue mb-3">Compensation Summary</h3>
        <CompRow label="Period Tech Profit (from jobs)" value={periodProfit} />
        <CompRow label="+ Bonuses"    value={bonusTotal} />
        <CompRow label="- Deductions" value={deductionTotal} />
        <div className="border-t-2 border-blue mt-3 pt-3">
          <CompRow label="Net Pay for Period" value={netPay} bold />
        </div>
      </div>

      <div className="bg-card rounded-2xl shadow p-4 border-l-4 border-gray-400">
        <h3 className="font-semibold text-ink mb-3">All-Time Balance</h3>
        <CompRow label="Lifetime Owed (Unpaid)" value={Number(allTime?.unpaid || 0)} />
        <CompRow label="Lifetime Paid"          value={Number(allTime?.paid   || 0)} />
      </div>
    </div>
  );
}

export default function TeamReport() {
  // David's 92: paid / unpaid per job (Approve and pay out).
  const { can: canP, canDo: canDoP } = useAuth();
  const canPayOut = canP('accounting_earnings', 'full') && canDoP('approve_payout');
  async function togglePaid(j, paid) {
    try { await api.post(`/payroll/earnings/job/${j.job_id}/paid`, { paid }); setReloadKey(k => k + 1); }
    // 409 while the job is in a Zelle payment waiting for the office: show the server's words.
    catch (e) { showSnack(e?.response?.data?.error || 'Could not update', 'error'); setReloadKey(k => k + 1); }
  }
  const { userId } = useParams();
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();

  const periods = useMemo(() => buildPeriods(), []);
  const [chip, setChip] = useState('this_month');
  const [custom, setCustom] = useState({ from: periods.this_month.from, to: periods.this_month.to });
  const period = chip === 'custom' ? custom : (periods[chip] || periods.this_month);

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sendOpen, setSendOpen] = useState(false);
  // QA#88: delete an unpaid bonus / unapplied deduction (server refuses paid/applied ones).
  const { can } = useAuth();
  const canWrite = can('accounting_earnings', 'full');
  const [reloadKey, setReloadKey] = useState(0);
  const [toDelete, setToDelete] = useState(null);   // { kind: 'bonuses'|'deductions', row }
  async function confirmDelete() {
    try {
      await api.delete(`/payroll/${toDelete.kind}/${toDelete.row.id}`);
      showSnack(toDelete.kind === 'bonuses' ? 'Bonus deleted' : 'Deduction deleted', 'success');
      setToDelete(null); setReloadKey(k => k + 1);
    } catch (err) { showSnack(err?.response?.data?.error || 'Could not delete', 'error'); }
  }

  useEffect(() => {
    if (!period.from || !period.to) return undefined;
    let cancelled = false;
    setLoading(true);
    reportsApi
      .getTechReport(userId, period)
      .then((data) => {
        if (!cancelled) setReport(data);
      })
      .catch((err) => {
        console.error('[TeamReport]', err);
        if (!cancelled) {
          setReport(null);
          showSnack(err?.response?.data?.error || 'Failed to load report', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // period values are primitives so this fires on chip change.
  }, [userId, period.from, period.to, reloadKey]);

  const actor      = report?.actor      || {};
  const summary    = report?.summary    || {};
  const jobs       = report?.jobs       || [];
  const bonuses    = report?.bonuses    || [];
  const deductions = report?.deductions || [];
  // all_time_balance shape: { unpaid, paid } (Bundle 4.6b). The prominent
  // top card still shows "owed" (matches the original Report Balance);
  // the CompensationSummary block below the jobs table shows both sides.
  const allTime = report?.all_time_balance || { unpaid: 0, paid: 0 };
  const allTimeBalanceUnpaid = Number(allTime.unpaid || 0);

  const actorColor = actor.color || '#1A73E8';

  return (
    <div className="p-4 max-w-3xl mx-auto">
      {/* Header */}
      <Button variant="outlined" className="mb-3" onClick={() => navigate(-1)}>
        <UpBack size={16} />
        Back
      </Button>

      <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={actor.name || 'Tech'} size="md" color={actorColor} />
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-ink truncate">
              {actor.name || 'Pay Statement'}
            </h1>
            <p className="text-sm text-muted">Pay Statement</p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <ExportReportMenu actorType="tech" actorId={userId} period={period} />
          {/* David 2026-12-18 (2): 1099 team members get the same report link as roster techs. */}
          {actor.worker_type === 'subcontractor' && <RosterLinkButton kind="team" rosterId={userId} name={actor.name} />}
          <Button onClick={() => setSendOpen(true)}>
            <UpSend size={16} />
            Send Report
          </Button>
        </div>
      </div>

      {/* Period chips (the one shared list) */}
      <Card className="mb-4">
        <PeriodChips value={chip} onChange={setChip} custom={custom} onCustomChange={setCustom} range={period} />
      </Card>

      {loading ? (
        <LoadingSpinner />
      ) : !report ? (
        <EmptyState
          icon={UpCard}
          title="Report unavailable"
          description="No data for this tech in the selected period."
        />
      ) : (
        <>
          {/* P2.27 Tech Balance Sheet — per-job settlement (Payment/Parts&Fees/Balance) +
              bottom TOTAL + REPORT BALANCE. Replaces the old all-time headline + 7-col table
              + Compensation Summary per David's spec (no top headline, no all-time line). */}
          {/* "I paid with Zelle" from a 1099 member's link waits here for Confirm / Reject. */}
          <PendingZelleCard claims={report.payment_claims} canDecide={canPayOut} onChanged={() => setReloadKey(k => k + 1)} />
          <CarriedCard carried={report.carried} />
          <TechBalanceSheet jobs={jobs} summary={summary} openBalance={report?.open_balance} onTogglePaid={canPayOut ? togglePaid : null} />

          {/* David's 102 D (item 12): salaried members' base salary for these dates (same as Payroll). */}
          {report?.salary && Number(report.salary.amount) > 0 && (
            <div className="bg-card rounded-2xl shadow p-4 mb-4 border-l-4 border-blue">
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold text-ink">Salary for these dates</span>
                <span className="text-lg font-bold text-ink">{formatMoney(report.salary.amount)}</span>
              </div>
              <p className="text-xs text-muted mt-1">
                {formatMoney(report.salary.base_salary)} per {report.salary.pay_period === 'weekly' ? 'week' : report.salary.pay_period === 'biweekly' ? 'two weeks' : 'month'}, counted by days. Paid outside the app; not in the balance above.
              </p>
            </div>
          )}

          {/* Bonuses */}
          {bonuses.length > 0 && (
            <div className="bg-card rounded-2xl shadow overflow-hidden mb-4">
              <div className="px-4 py-3 border-b border-hairline font-semibold text-green-700">
                Bonuses ({bonuses.length})
              </div>
              <table className="w-full text-sm">
                <tbody>
                  {bonuses.map((b, i) => (
                    <tr key={b.id || i} className="border-b border-hairline last:border-0">
                      <td className="px-4 py-2.5 text-ink">
                        {b.reason || b.description || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted whitespace-nowrap">
                        {b.created_at
                          ? new Date(b.created_at).toLocaleDateString()
                          : ''}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-green-600 whitespace-nowrap">
                        +{formatMoney(b.amount)}
                      </td>
                      <td className="px-2 py-1 text-right w-[1%]">
                        {canWrite && !b.paid && b.id && (
                          <Button variant="ghost-danger" onClick={() => setToDelete({ kind: 'bonuses', row: b })} aria-label="Delete bonus">Delete</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Deductions */}
          {deductions.length > 0 && (
            <div className="bg-card rounded-2xl shadow overflow-hidden mb-4">
              <div className="px-4 py-3 border-b border-hairline font-semibold text-red-700">
                Deductions ({deductions.length})
              </div>
              <table className="w-full text-sm">
                <tbody>
                  {deductions.map((d, i) => (
                    <tr key={d.id || i} className="border-b border-hairline last:border-0">
                      <td className="px-4 py-2.5 text-ink">
                        {d.reason || d.description || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted whitespace-nowrap">
                        {d.created_at
                          ? new Date(d.created_at).toLocaleDateString()
                          : ''}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-red-600 whitespace-nowrap">
                        -{formatMoney(d.amount)}
                      </td>
                      <td className="px-2 py-1 text-right w-[1%]">
                        {canWrite && !d.applied && d.id && (
                          <Button variant="ghost-danger" onClick={() => setToDelete({ kind: 'deductions', row: d })} aria-label="Delete deduction">Delete</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <Modal isOpen={!!toDelete} onClose={() => setToDelete(null)} title={toDelete?.kind === 'bonuses' ? 'Delete bonus?' : 'Delete deduction?'}>
        <p className="text-sm text-ink mb-4">{toDelete?.row?.reason || 'This entry'} ({formatMoney(toDelete?.row?.amount)}) will be removed. This cannot be undone.</p>
        <div className="flex gap-2 justify-end">
          <Button variant="outlined" onClick={() => setToDelete(null)}>Cancel</Button>
          <Button variant="danger" onClick={confirmDelete}>Delete</Button>
        </div>
      </Modal>
      <SendReportModal
        isOpen={sendOpen}
        onClose={() => setSendOpen(false)}
        actorType="tech"
        actorId={userId}
        actorName={actor.name || 'Technician'}
        defaultEmail={actor.email}
        defaultPhone={actor.phone}
        period={period}
      />
    </div>
  );
}
