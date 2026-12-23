import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle, Receipt, Calculator } from 'lucide-react';
import { UpRefresh } from '../components/ui/icons';
import { Card, LoadingSpinner, Button, Modal, Tabs } from '../components/ui';
import api, { reportsApi, payrollApi } from '../lib/api';
import { payrollExtraApi } from '../lib/api-payroll-extra';
import { buildPeriods, periodChipLabel } from '../lib/reportPeriods';
import PeriodChips from '../components/PeriodChips';
import { useSnackbar } from '../components/ui/Snackbar';
import { useAuth } from '../hooks/useAuth';
import ExportChoice from '../components/ExportChoice';
import TechPaySettingsModal from '../components/TechPaySettingsModal';
import PayrollOverviewTab from './payroll/PayrollOverviewTab';
import PayrollJobReportTab from './payroll/PayrollJobReportTab';
import PayrollByTechTab from './payroll/PayrollByTechTab';
import { AddAmountModal, actorName } from './payroll/payrollShared';

// Payroll & Reports hub. Mirrors Android PayrollScreens.kt PayrollScreen:
// period chips (the one shared list: Today, This Week, Last Week, This Month, Last Month, YTD,
// Custom; David 2026-12-18), Mark range paid, Refresh,
// Simulator + Reimburse quick-access, and Overview / Job Report / By Tech tabs, all
// driven by GET /payroll/summary and GET /payroll/job-report (same routes as Android).
// Export CSV is web-only and kept from the previous web page.

function downloadBlob(blob, filename) {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'jobs', label: 'Job Report' },
  { id: 'bytech', label: 'By Tech' },
];

export default function Payroll() {
  const { showSnack } = useSnackbar();
  const { can } = useAuth();
  const navigate = useNavigate();
  const canWrite = can('accounting_earnings', 'full');

  const [period, setPeriod] = useState('this_month'); // P2.20: month-to-date default, same as Android
  const [custom, setCustom] = useState(() => buildPeriods().this_month);
  const [tab, setTab] = useState('overview');

  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [jobReport, setJobReport] = useState(null);
  const [jobReportLoading, setJobReportLoading] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [showMarkPaid, setShowMarkPaid] = useState(false);
  const [marking, setMarking] = useState(false);
  const [paySettingsFor, setPaySettingsFor] = useState(null); // QA#45: { id, name }
  const [bonusFor, setBonusFor] = useState(null);
  const [deductFor, setDeductFor] = useState(null);
  // David 2026-12-23: remove a "Job moved to NAME" line so the tech keeps the money.
  const [keepFor, setKeepFor] = useState(null);
  const [keeping, setKeeping] = useState(false);

  // Every chip sends its own from / to (the server only knows a few period names).
  const bounds = period === 'custom' ? custom : (buildPeriods()[period] || buildPeriods().this_month);
  const customReady = !!(bounds?.from && bounds?.to);
  const params = customReady ? { from: bounds.from, to: bounds.to } : {};
  const paramsKey = JSON.stringify(params);

  const loadSummary = useCallback(async () => {
    if (!customReady) return;
    setSummaryLoading(true);
    try {
      const res = await payrollExtraApi.getSummary(JSON.parse(paramsKey));
      setSummary(res.data || null);
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to load payroll', 'error');
    } finally {
      setSummaryLoading(false);
    }
  }, [paramsKey, customReady, showSnack]);

  const loadJobReport = useCallback(async () => {
    if (!customReady) return;
    setJobReportLoading(true);
    try {
      const res = await payrollExtraApi.getJobReport(JSON.parse(paramsKey));
      setJobReport(res.data || null);
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to load job report', 'error');
    } finally {
      setJobReportLoading(false);
    }
  }, [paramsKey, customReady, showSnack]);

  useEffect(() => { loadSummary(); }, [loadSummary]);
  useEffect(() => { if (tab === 'jobs') loadJobReport(); }, [tab, loadJobReport]);

  function refresh() {
    loadSummary();
    if (tab === 'jobs') loadJobReport();
  }

  // The server echoes the resolved window (company timezone) as summary.period.
  const range = summary?.period || {};
  const rangeFrom = range.from || '';
  const rangeTo = range.to || '';

  async function handleMarkPaid() {
    setMarking(true);
    try {
      const res = await payrollApi.markEarningsPaid({ from: rangeFrom, to: rangeTo });
      setShowMarkPaid(false);
      const n = Number(res.data?.count);
      showSnack(Number.isFinite(n) ? `Marked ${n} earning(s) paid` : (res.data?.message || 'Earnings marked paid'), 'success');
      refresh();
    } catch (err) {
      showSnack(err.response?.data?.error || 'Failed to mark paid', 'error');
    } finally { setMarking(false); }
  }

  async function handleExport(fmt = 'csv') {
    if (!rangeFrom || !rangeTo) return;
    try {
      setExporting(true);
      const res = await reportsApi.exportEarnings(rangeFrom, rangeTo, undefined, fmt);
      downloadBlob(res.data, `payroll-${rangeFrom}-to-${rangeTo}.${fmt}`);
      showSnack('Report downloaded!', 'success');
    } catch { showSnack('Export failed', 'error'); }
    finally { setExporting(false); }
  }

  async function handleAddBonus(amount, reason) {
    try {
      await payrollExtraApi.addBonus({ user_id: bonusFor.id, amount, reason });
      setBonusFor(null);
      showSnack('Bonus added', 'success');
      loadSummary();
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to add bonus', 'error');
    }
  }

  async function handleAddDeduction(amount, reason) {
    try {
      await payrollExtraApi.addDeduction({ user_id: deductFor.id, amount, reason, deduction_type: 'other' });
      setDeductFor(null);
      showSnack('Deduction added', 'success');
      loadSummary();
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to add deduction', 'error');
    }
  }

  return (
    <div className="p-4 max-w-3xl mx-auto pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h1 className="text-xl font-bold text-ink">Payroll &amp; Reports</h1>
        <div className="flex flex-wrap gap-2">
          {canWrite && (
            <Button variant="success" onClick={() => setShowMarkPaid(true)} disabled={!rangeFrom || !rangeTo}>
              <CheckCircle size={16} /> Mark Paid
            </Button>
          )}
          <Button variant="outlined" onClick={refresh} aria-label="Refresh">
            <UpRefresh size={16} /> Refresh
          </Button>
          {rangeFrom && rangeTo && <ExportChoice onExport={handleExport} busy={exporting} />}
        </div>
      </div>

      {/* Period (Android: period picker sheet in the top bar) */}
      <Card className="mb-3">
        <PeriodChips value={period} onChange={setPeriod} custom={custom} onCustomChange={setCustom} testId="payroll-period-chips" />
        {rangeFrom && rangeTo && (
          <p className="text-[12px] text-muted mt-2">{periodChipLabel(period)}: {rangeFrom} to {rangeTo}</p>
        )}
      </Card>

      {/* Quick-access row (Android: Simulator / Reimburse) */}
      <div className="flex gap-2 mb-3">
        <Button className="flex-1" onClick={() => navigate('/payroll/simulator')}>
          <Calculator size={16} /> Simulator
        </Button>
        <Button className="flex-1" onClick={() => navigate('/payroll/reimbursements')}>
          <Receipt size={16} /> Reimburse
        </Button>
      </div>

      <div className="mb-3">
        <Tabs tabs={TABS} active={tab} onChange={setTab} />
      </div>

      {tab === 'jobs' ? (
        <PayrollJobReportTab report={jobReport} loading={jobReportLoading} />
      ) : summaryLoading ? (
        <LoadingSpinner />
      ) : tab === 'bytech' ? (
        <PayrollByTechTab summary={summary} />
      ) : (
        <PayrollOverviewTab
          summary={summary}
          canWrite={canWrite}
          onBonus={(t) => setBonusFor({ id: t.id, name: actorName(t) })}
          onDeduct={(t) => setDeductFor({ id: t.id, name: actorName(t) })}
          onSettings={(t) => setPaySettingsFor({ id: t.id, name: actorName(t) })}
          onKeepMoved={(t, a) => setKeepFor({ tech: t, line: a })}
        />
      )}

      <Modal isOpen={!!keepFor} onClose={() => setKeepFor(null)} title="Let them keep the money?"
        footer={<>
          <Button variant="outlined" onClick={() => setKeepFor(null)}>Cancel</Button>
          <Button loading={keeping} onClick={async () => {
            setKeeping(true);
            try {
              await api.post(`/payroll/earnings/moved/${keepFor.line.earning_id}/keep`);
              showSnack('Line removed. They keep the money.', 'success');
              setKeepFor(null); loadSummary();
            } catch (err) { showSnack(err?.response?.data?.error || 'Could not remove the line', 'error'); }
            finally { setKeeping(false); }
          }}>Remove line</Button>
        </>}>
        <p className="text-base text-ink">
          {keepFor ? `${keepFor.line.label}. ${actorName(keepFor.tech)} was already paid for it. Remove this line and nothing is taken back from the next pay.` : ''}
        </p>
      </Modal>

      <TechPaySettingsModal
        userId={paySettingsFor?.id}
        name={paySettingsFor?.name}
        onClose={(saved) => { setPaySettingsFor(null); if (saved) loadSummary(); }}
      />

      <AddAmountModal
        isOpen={!!bonusFor}
        title={`Add Bonus for ${bonusFor?.name || ''}`}
        confirmLabel="Add Bonus"
        confirmVariant="success"
        onConfirm={handleAddBonus}
        onClose={() => setBonusFor(null)}
      />

      <AddAmountModal
        isOpen={!!deductFor}
        title={`Add Deduction for ${deductFor?.name || ''}`}
        confirmLabel="Add Deduction"
        confirmVariant="danger"
        onConfirm={handleAddDeduction}
        onClose={() => setDeductFor(null)}
      />

      {/* Mark range paid confirm (money action) */}
      <Modal
        isOpen={showMarkPaid}
        onClose={() => { if (!marking) setShowMarkPaid(false); }}
        title="Mark range paid?"
        footer={(
          <>
            <Button variant="outlined" onClick={() => setShowMarkPaid(false)} disabled={marking}>Cancel</Button>
            <Button variant="success" onClick={handleMarkPaid} loading={marking}>Mark Paid</Button>
          </>
        )}
      >
        <p className="text-ink">
          Mark all earnings in <strong>{periodChipLabel(period)}</strong> ({rangeFrom} to {rangeTo}) as paid? This records that the team was paid for this range and lowers balance owed. Earnings can still recompute if a payment or refund lands later.
        </p>
      </Modal>
    </div>
  );
}
