import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, DollarSign, Receipt, Paperclip, Clock } from 'lucide-react';
import { UpBack, UpRefresh } from '../../components/ui/icons';
import { Card, Avatar, Button, Badge, Modal, Tabs, LoadingSpinner, EmptyState } from '../../components/ui';
import { useSnackbar } from '../../components/ui/Snackbar';
import { useAuth } from '../../hooks/useAuth';
import { payrollExtraApi } from '../../lib/api-payroll-extra';
import { num, money, COLORS } from './payrollShared';

// Material Reimbursements. Mirrors Android ReimbursementsScreen.kt: loads every row once
// (GET /payroll/reimbursements), Pending / Approved / Paid tabs filter client-side, banner
// totals pending + approved. Approve -> POST .../:id/approve. Mark Paid -> POST .../:id/pay
// behind a confirm Modal (money action).

const TABS = [
  { id: 'pending', label: 'Pending' },
  { id: 'approved', label: 'Approved' },
  { id: 'paid', label: 'Paid' },
];

const techName = (r) => `${r.first_name || ''} ${r.last_name || ''}`.trim() || 'Unknown tech';
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

function ReimbursementCard({ item, canWrite, busy, onApprove, onPay }) {
  const jobDate = item.job_date ? String(item.job_date).slice(0, 10) : null;
  return (
    <Card>
      <div className="flex items-center gap-3">
        <Avatar name={techName(item)} size="md" color={item.color || COLORS.blue} />
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-ink truncate">{techName(item)}</p>
          {item.job_number && (
            <p className="text-[12px] text-muted truncate">Job {item.job_number}{jobDate ? `, ${jobDate}` : ''}</p>
          )}
          {item.job_title && <p className="text-[12px] text-muted truncate">{item.job_title}</p>}
        </div>
        <div className="flex flex-col items-end gap-1 flex-shrink-0">
          <span className="font-bold" style={{ color: COLORS.orange }}>{money(item.amount)}</span>
          <Badge status={item.status} label={cap(item.status)} />
        </div>
      </div>

      {item.description && <p className="text-[13px] text-muted mt-2">{item.description}</p>}

      {item.receipt_url && (
        <p className="flex items-center gap-1 text-[12px] text-blue mt-1">
          <Paperclip size={14} /> Receipt attached
        </p>
      )}

      {canWrite && item.status === 'pending' && (
        <Button className="w-full mt-3" onClick={() => onApprove(item)} loading={busy}>
          <Check size={16} /> Approve
        </Button>
      )}
      {canWrite && item.status === 'approved' && (
        <Button variant="success" className="w-full mt-3" onClick={() => onPay(item)} disabled={busy}>
          <DollarSign size={16} /> Mark Paid
        </Button>
      )}
    </Card>
  );
}

export default function Reimbursements() {
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const { can } = useAuth();
  const canWrite = can('accounting_earnings', 'full');

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('pending');
  const [busyId, setBusyId] = useState(null);
  const [payTarget, setPayTarget] = useState(null);
  const [paying, setPaying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await payrollExtraApi.getReimbursements();
      setItems(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to load reimbursements', 'error');
    } finally {
      setLoading(false);
    }
  }, [showSnack]);

  useEffect(() => { load(); }, [load]);

  const totalPending = (items || [])
    .filter((r) => r.status === 'pending' || r.status === 'approved')
    .reduce((s, r) => s + num(r.amount), 0);
  const filtered = (items || []).filter((r) => r.status === tab);

  async function approve(item) {
    setBusyId(item.id);
    try {
      await payrollExtraApi.approveReimbursement(item.id);
      showSnack('Approved', 'success');
      load();
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to approve', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function confirmPay() {
    if (!payTarget) return;
    setPaying(true);
    try {
      await payrollExtraApi.payReimbursement(payTarget.id);
      setPayTarget(null);
      showSnack('Marked as paid', 'success');
      load();
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to mark paid', 'error');
    } finally {
      setPaying(false);
    }
  }

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24">
      <div className="flex items-center gap-3 mb-4">
        <Button variant="outlined" aria-label="Back" onClick={() => navigate('/payroll')} className="!px-2.5 min-w-[44px]">
          <UpBack size={20} />
        </Button>
        <h1 className="flex-1 text-xl font-bold text-ink">Material Reimbursements</h1>
        <Button variant="outlined" aria-label="Refresh" onClick={load} className="!px-2.5 min-w-[44px]">
          <UpRefresh size={18} />
        </Button>
      </div>

      {totalPending > 0 && (
        <div className="mb-3 rounded-[11px] border-[0.5px] p-4 flex items-center gap-3"
          style={{ borderColor: COLORS.orange, backgroundColor: 'rgba(217,119,6,0.10)' }}>
          <Clock size={24} style={{ color: COLORS.orange }} />
          <div className="flex-1 min-w-0">
            <p className="font-semibold" style={{ color: COLORS.orange }}>Pending Reimbursements</p>
            <p className="text-[12px] text-muted">Total owed to technicians for materials they purchased</p>
          </div>
          <span className="font-bold" style={{ color: COLORS.orange }}>{money(totalPending)}</span>
        </div>
      )}

      <div className="mb-3">
        <Tabs tabs={TABS} active={tab} onChange={setTab} />
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : filtered.length === 0 ? (
        <EmptyState icon={Receipt} title={`No ${tab} reimbursements`} />
      ) : (
        <div className="space-y-2">
          {filtered.map((item) => (
            <ReimbursementCard
              key={item.id}
              item={item}
              canWrite={canWrite}
              busy={busyId === item.id}
              onApprove={approve}
              onPay={setPayTarget}
            />
          ))}
        </div>
      )}

      {/* Pay confirm (money action) */}
      <Modal
        isOpen={!!payTarget}
        onClose={() => { if (!paying) setPayTarget(null); }}
        title="Mark reimbursement paid?"
        footer={(
          <>
            <Button variant="outlined" onClick={() => setPayTarget(null)} disabled={paying}>Cancel</Button>
            <Button variant="success" onClick={confirmPay} loading={paying}>Mark Paid</Button>
          </>
        )}
      >
        {payTarget && (
          <div className="space-y-2 text-ink">
            <p>
              Record that <strong>{techName(payTarget)}</strong> was paid <strong>{money(payTarget.amount)}</strong> for
              this material reimbursement?
            </p>
            {payTarget.job_number && <p className="text-[13px] text-muted">Job {payTarget.job_number}</p>}
            {payTarget.description && <p className="text-[13px] text-muted">{payTarget.description}</p>}
            <p className="text-[13px] text-muted">This cannot be undone from the app.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
