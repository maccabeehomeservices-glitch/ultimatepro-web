import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../lib/api';
import { Settings, Plus, Minus, ArrowRight, Briefcase } from 'lucide-react';
import { Card, Avatar, Button, EmptyState } from '../../components/ui';
import {
  num, money, COLORS, FinStat, MiniStat, actorType, actorReportPath, actorName,
} from './payrollShared';

// Android PayrollScreens.kt OverviewTab + TechPayCard.
function payLine(t) {
  const type = actorType(t);
  if (type === 'source') return `Source, ${Math.trunc(num(t.commission_pct))}% allocation`;
  if (num(t.hourly_rate) > 0 && num(t.commission_pct) === 0) return `Hourly @ ${money(t.hourly_rate)}/hr`;
  return `Commission ${Math.trunc(num(t.commission_pct))}%`;
}

function TechPayCard({ tech, canWrite, onBonus, onDeduct, onSettings, unpaid }) {
  const navigate = useNavigate();
  const name = actorName(tech);
  const color = tech.color || COLORS.blue;
  const balance = num(tech.balance_owed);
  const isUserTech = actorType(tech) === 'tech';
  const reportPath = actorReportPath(tech);

  return (
    <Card>
      <div className="flex items-center gap-3">
        <Avatar name={name} size="md" color={color} />
        <div className="flex-1 min-w-0">
          <p className="font-bold text-ink truncate">{name}</p>
          <p className="text-[12px] text-muted truncate">{payLine(tech)}</p>
          <p className="text-[12px] text-muted">
            {num(tech.jobs_count)} jobs, {num(tech.total_hours).toFixed(1)}h
          </p>
        </div>
        {isUserTech && canWrite && (
          <Button
            variant="outlined"
            aria-label={`Pay settings for ${name}`}
            onClick={() => onSettings(tech)}
            className="!px-2.5 min-w-[44px]"
          >
            <Settings size={18} />
          </Button>
        )}
        <div className="text-right flex-shrink-0">
          <p className="font-bold text-[18px]" style={{ color: balance > 0 ? COLORS.green : COLORS.slate }}>
            {money(balance)}
          </p>
          <p className="text-[11px] text-muted">balance owed</p>
          {/* David's 92: all-time unpaid balance for this tech (any date) */}
          {unpaid != null && <p className="text-[11px] text-muted">All time unpaid {money(unpaid)}</p>}
          {num(tech.salary_amount) > 0 && <p className="text-[11px] text-muted">salary for these dates {money(tech.salary_amount)}</p>}
        </div>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mt-3">
        <MiniStat label="Sales" value={money(tech.total_sales)} color={COLORS.blue} />
        <MiniStat label="Material" value={`-${money(tech.total_material)}`} color={COLORS.slate} />
        <MiniStat label="Earnings" value={money(tech.gross_earnings)} color={COLORS.purple} />
        <MiniStat label="Bonuses" value={`+${money(tech.pending_bonuses)}`} color={COLORS.green} />
        <MiniStat label="Deducts" value={`-${money(tech.pending_deductions)}`} color={COLORS.red} />
      </div>

      {/* Refund on a job that was already paid: comes off this pay as a minus line. */}
      {(tech.adjustments || []).length > 0 && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2" data-testid="pay-adjustments">
          {tech.adjustments.map(a => (
            <div key={a.job_id} className="flex justify-between text-[12px]">
              <span className="text-ink truncate">
                {num(a.amount) < 0 ? 'Refund' : 'Change'} on paid job {a.job_number || ''}
                {a.refunded_at ? ` (${new Date(a.refunded_at).toLocaleDateString()})` : ''}
              </span>
              <span className="font-semibold flex-shrink-0 ml-2" style={{ color: num(a.amount) < 0 ? COLORS.red : COLORS.green }}>
                {num(a.amount) < 0 ? `-${money(Math.abs(num(a.amount)))}` : `+${money(num(a.amount))}`}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-2 mt-3">
        <Button
          className="flex-1 !px-2"
          disabled={!reportPath}
          onClick={() => reportPath && navigate(reportPath)}
        >
          <ArrowRight size={16} /> Full Report
        </Button>
        {isUserTech && canWrite && (
          <>
            <Button variant="success" className="flex-1 !px-2" onClick={() => onBonus(tech)}>
              <Plus size={16} /> Bonus
            </Button>
            <Button variant="danger" className="flex-1 !px-2" onClick={() => onDeduct(tech)}>
              <Minus size={16} /> Deduct
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

export default function PayrollOverviewTab({ summary, canWrite, onBonus, onDeduct, onSettings }) {
  const totals = summary?.totals || {};
  const techs = summary?.techs || [];
  const [unpaid, setUnpaid] = useState({});
  useEffect(() => {
    api.get('/payroll/unpaid').then(r => setUnpaid(Object.fromEntries((r.data || []).map(u => [u.id, num(u.unpaid_balance)])))).catch(() => {});
  }, [summary]);

  return (
    <div className="space-y-3">
      <Card metric>
        <p className="font-bold text-ink mb-3">Company Overview</p>
        <div className="grid grid-cols-3 gap-2">
          <FinStat label="Total Sales" value={money(totals.total_sales)} color={COLORS.blue} />
          <FinStat label="Material" value={`-${money(totals.total_material)}`} color={COLORS.slate} />
          <FinStat label="Source Cost" value={`-${money(totals.total_source_cost)}`} color={COLORS.orange} />
        </div>
        <div className="border-t border-hairline my-3" />
        <div className="grid grid-cols-3 gap-2">
          <FinStat label="Tech Payout" value={money(totals.total_tech_cost)} color={COLORS.purple} />
          <FinStat label="Company Profit" value={money(totals.total_company_profit)} color={COLORS.green} />
          <FinStat label="Jobs" value={String(num(totals.total_jobs))} color={COLORS.slate} />
        </div>
      </Card>

      <p className="font-bold text-ink pt-1">Technician Payroll</p>

      {techs.length === 0 ? (
        <EmptyState icon={Briefcase} title="No completed jobs in this period" />
      ) : (
        (techs || []).map((t, i) => (
          <TechPayCard
            key={`${actorType(t)}-${t.id || i}`}
            tech={t}
            canWrite={canWrite}
            onBonus={onBonus}
            onDeduct={onDeduct}
            onSettings={onSettings}
            unpaid={unpaid[t.id] ?? null}
          />
        ))
      )}
    </div>
  );
}
