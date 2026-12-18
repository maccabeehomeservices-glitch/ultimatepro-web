import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { UpBack, UpSend, UpCard } from '../components/ui/icons';
import { reportsApi, formatMoney } from '../lib/api';
import { Card, LoadingSpinner, EmptyState, Avatar, Button } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';
import SendReportModal from '../components/SendReportModal';
import ExportReportMenu from '../components/ExportReportMenu';
import TechBalanceSheet from '../components/TechBalanceSheet';
import { RosterLinkButton, PendingZelleCard, CarriedCard } from '../components/RosterPayPanel';
import api from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { buildPeriods } from '../lib/reportPeriods';
import PeriodChips from '../components/PeriodChips';

// Same layout as TeamReport — different actorType, no bonuses/deductions
// detail tables (roster_techs has no bonuses/deductions tables backend-side,
// so the response's bonuses[] / deductions[] are always empty). The
// Compensation Summary block still renders; with zero bonus/deduction, Net
// Pay equals Period Tech Profit which is the right number for roster.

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

function CompensationSummary({ summary, allTime }) {
  const periodProfit = Number(summary?.total_tech_profit || 0);
  // Roster has no bonuses/deductions, so Net Pay = Period Tech Profit.
  const netPay = periodProfit;

  return (
    <div className="space-y-4 mb-4">
      <div className="bg-card rounded-2xl shadow p-4 border-l-4 border-blue">
        <h3 className="font-semibold text-blue mb-3">Compensation Summary</h3>
        <CompRow label="Period Tech Profit (from jobs)" value={periodProfit} />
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

export default function RosterReport() {
  // David's 92: paid / unpaid per job (Approve and pay out).
  const { can: canP, canDo: canDoP } = useAuth();
  const canPayOut = canP('accounting_earnings', 'full') && canDoP('approve_payout');
  const reload = () => reportsApi.getRosterReport(rosterId, period).then(setReport).catch(() => {});
  async function togglePaid(j, paid) {
    try { await api.post(`/payroll/earnings/job/${j.job_id}/paid`, { paid }); reload(); }
    // 409 while the job is in a Zelle payment waiting for the office: show the server's words.
    catch (e) { showSnack(e?.response?.data?.error || 'Could not update', 'error'); reload(); }
  }
  const { rosterId } = useParams();
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();

  const periods = useMemo(() => buildPeriods(), []);
  const [chip, setChip] = useState('this_month');
  const [custom, setCustom] = useState({ from: periods.this_month.from, to: periods.this_month.to });
  const period = chip === 'custom' ? custom : (periods[chip] || periods.this_month);

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sendOpen, setSendOpen] = useState(false);

  useEffect(() => {
    if (!period.from || !period.to) return undefined;
    let cancelled = false;
    setLoading(true);
    reportsApi
      .getRosterReport(rosterId, period)
      .then((data) => {
        if (!cancelled) setReport(data);
      })
      .catch((err) => {
        console.error('[RosterReport]', err);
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
  }, [rosterId, period.from, period.to]);

  const actor   = report?.actor   || {};
  const summary = report?.summary || {};
  const jobs    = report?.jobs    || [];
  const allTime = report?.all_time_balance || { unpaid: 0, paid: 0 };
  const allTimeBalanceUnpaid = Number(allTime.unpaid || 0);

  const actorColor = actor.color || '#6B7280';

  return (
    <div className="p-4 max-w-3xl mx-auto">
      <Button variant="outlined" className="mb-3" onClick={() => navigate(-1)}>
        <UpBack size={16} />
        Back
      </Button>

      <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={actor.name || 'Roster'} size="md" color={actorColor} />
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-ink truncate">
              {actor.name || 'Pay Statement'}
            </h1>
            <p className="text-sm text-muted">Pay Statement (Roster)</p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <ExportReportMenu actorType="roster" actorId={rosterId} period={period} />
          {/* David 2026-12-18: the tech's own report link, in addition to Export / Send. */}
          <RosterLinkButton rosterId={rosterId} name={actor.name} />
          <Button onClick={() => setSendOpen(true)}>
            <UpSend size={16} />
            Send Report
          </Button>
        </div>
      </div>

      <Card className="mb-4">
        <PeriodChips value={chip} onChange={setChip} custom={custom} onCustomChange={setCustom} range={period} />
      </Card>

      {loading ? (
        <LoadingSpinner />
      ) : !report ? (
        <EmptyState
          icon={UpCard}
          title="Report unavailable"
          description="No data for this roster tech in the selected period."
        />
      ) : (
        <>
          {/* David 2026-12-18: "I paid with Zelle" from the tech's link waits here for Confirm / Reject. */}
          <PendingZelleCard claims={report.payment_claims} canDecide={canPayOut} onChanged={reload} />
          {/* David 2026-12-18 (2): jobs that changed after they were paid carry to the next pay. */}
          <CarriedCard carried={report.carried} />
          {/* P2.27 Tech Balance Sheet (same shared component as TeamReport + the PDF). */}
          <TechBalanceSheet jobs={jobs} summary={summary} openBalance={report?.open_balance} onTogglePaid={canPayOut ? togglePaid : null} />
        </>
      )}

      <SendReportModal
        isOpen={sendOpen}
        onClose={() => setSendOpen(false)}
        actorType="roster"
        actorId={rosterId}
        actorName={actor.name || 'Roster Tech'}
        defaultEmail={actor.email}
        defaultPhone={actor.phone}
        period={period}
      />
    </div>
  );
}
