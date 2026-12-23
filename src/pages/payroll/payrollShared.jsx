import { useEffect, useState } from 'react';
import { Button, Input, Modal } from '../../components/ui';

// Backend returns SUM(numeric) fields as JSON strings ("780.00"). Parse string or number,
// like Android numD().
export const num = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

export const money = (v) =>
  '$' + num(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const signedMoney = (v) => (num(v) < 0 ? '-' : '') + money(Math.abs(num(v)));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Android fmtReportDate: "2026-07-07T00:00:00.000Z" -> "Jul 7, 2026"
export function fmtReportDate(raw) {
  if (!raw) return '';
  const p = String(raw).slice(0, 10).split('-');
  if (p.length !== 3) return String(raw).slice(0, 10);
  const m = MONTHS[(parseInt(p[1], 10) || 1) - 1] || p[1];
  return `${m} ${parseInt(p[2], 10) || p[2]}, ${p[0]}`;
}

// The period chips live in lib/reportPeriods.js (one list for every report screen).

// Summary actor -> Android actorType -> existing web per-actor report route.
export const actorType = (t) => (t?.is_source ? 'source' : t?.is_roster ? 'roster' : 'tech');
export function actorReportPath(t) {
  const type = actorType(t);
  if (!t?.id) return null;
  if (type === 'source') return `/reports/source/${t.id}`;
  if (type === 'roster') return `/reports/roster/${t.id}`;
  return `/reports/team/${t.id}`;
}
export const actorName = (t) => `${t?.first_name || ''} ${t?.last_name || ''}`.trim() || 'Unknown';

export const COLORS = {
  blue: '#2D6FC2',
  slate: '#64748B',
  orange: '#D97706',
  purple: '#7C3AED',
  green: '#16A34A',
  red: '#DC2626',
};

// David 2026-12-23: the Payroll card says who owes whom like the tech report (server `settle`:
// pay minus the money the tech holds, + = the tech owes the company). Sources keep the old balance.
// Mirrors Android PayrollScreens.kt owedAmount / owedLabel / owedColor.
export function owedAmount(t) {
  return t?.settle ? Math.abs(num(t.settle.total)) : num(t?.balance_owed);
}
export function owedLabel(t, old) {
  const d = t?.settle?.direction;
  return d === 'tech_owes' ? 'owes the company' : d === 'company_owes' ? 'the company owes' : d === 'even' ? 'even' : old;
}
export function owedColor(t) {
  const d = t?.settle?.direction;
  if (d === 'tech_owes') return COLORS.green;
  if (d === 'company_owes') return COLORS.red;
  if (d === 'even') return COLORS.slate;
  return num(t?.balance_owed) > 0 ? COLORS.green : COLORS.slate;
}

export function FinStat({ label, value, color }) {
  return (
    <div className="flex flex-col items-center text-center min-w-0">
      <span className="font-bold text-[14px] truncate max-w-full" style={{ color }}>{value}</span>
      <span className="text-[11px] text-muted">{label}</span>
    </div>
  );
}

export function MiniStat({ label, value, color }) {
  return (
    <div className="flex flex-col items-center text-center min-w-0">
      <span className="font-bold text-[12px] truncate max-w-full" style={{ color }}>{value}</span>
      <span className="text-[12px] text-muted">{label}</span>
    </div>
  );
}

// Android AddAmountDialog: Amount ($) + Reason, confirm enabled when amount > 0 and reason set.
export function AddAmountModal({ isOpen, title, confirmLabel, confirmVariant = 'success', onConfirm, onClose }) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) { setAmount(''); setReason(''); setSaving(false); }
  }, [isOpen]);

  const amt = parseFloat(amount);
  const valid = Number.isFinite(amt) && amt > 0 && reason.trim() !== '';

  async function submit() {
    if (!valid || saving) return;
    setSaving(true);
    try {
      await onConfirm(amt, reason.trim());
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => { if (!saving) onClose(); }}
      title={title}
      footer={(
        <>
          <Button variant="outlined" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant={confirmVariant} onClick={submit} disabled={!valid} loading={saving}>
            {confirmLabel}
          </Button>
        </>
      )}
    >
      <div className="space-y-3 [&_input]:text-[16px]">
        <Input
          label="Amount ($)"
          type="number"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.00"
        />
        <Input
          label="Reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
    </Modal>
  );
}
