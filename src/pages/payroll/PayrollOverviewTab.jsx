import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../lib/api';
import { useAuth } from '../../hooks/useAuth';
import { Settings, Plus, Minus, ArrowRight, Briefcase } from 'lucide-react';
import { Card, Avatar, Button, EmptyState } from '../../components/ui';
import {
  num, money, COLORS, FinStat, MiniStat, actorType, actorReportPath, actorName,
  owedAmount, owedLabel, owedColor,
} from './payrollShared';

// Android PayrollScreens.kt OverviewTab + TechPayCard.
function payLine(t) {
  const type = actorType(t);
  if (type === 'source') return `Source, ${Math.trunc(num(t.commission_pct))}% allocation`;
  if (num(t.hourly_rate) > 0 && num(t.commission_pct) === 0) return `Hourly @ ${money(t.hourly_rate)}/hr`;
  return `Commission ${Math.trunc(num(t.commission_pct))}%`;
}

function TechPayCard({ tech, canWrite, onBonus, onDeduct, onSettings, unpaid, onKeepMoved }) {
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
          <p className="font-bold text-[18px]" style={{ color: owedColor(tech) }} data-testid="pay-card-owed">
            {money(owedAmount(tech))}
          </p>
          <p className="text-[11px] text-muted" data-testid="pay-card-owed-label">{owedLabel(tech, 'balance owed')}</p>
          {tech.settle && Math.abs(balance + num(tech.settle.total)) > 0.004 && (
            <p className="text-[11px] text-muted">Pay only {money(balance)}</p>
          )}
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

      {/* Refund on a job that was already paid: comes off this pay as a minus line.
          David 2026-12-23: a paid job moved to someone else: "Job moved to NAME, JOB-x"; the owner
          can remove the line so they keep the money. */}
      {(tech.adjustments || []).length > 0 && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2" data-testid="pay-adjustments">
          {tech.adjustments.map(a => (
            <div key={a.earning_id || a.job_id} className="flex justify-between items-center gap-2 text-[12px]" data-testid={a.moved ? 'moved-line' : undefined}>
              <span className="text-ink truncate">
                {a.moved ? a.label : <>{num(a.amount) < 0 ? 'Refund' : 'Change'} on paid job {a.job_number || ''}
                {a.refunded_at ? ` (${new Date(a.refunded_at).toLocaleDateString()})` : ''}</>}
              </span>
              {a.moved && canWrite && onKeepMoved && (
                <button type="button" onClick={() => onKeepMoved(tech, a)}
                  className="flex-shrink-0 rounded-lg border border-hairline bg-card px-2 min-h-[44px] text-[12px] font-semibold text-blue">
                  Let them keep it
                </button>
              )}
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

// David's 102 D (item 16): who owes whom, every party paid from a job. + = we owe them, - = they owe us.
const TYPE_LABEL = { tech: 'Team', roster: 'Roster', source: 'Source', partner: 'Partner' };
function owedText(n) {
  if (Math.abs(n) < 0.005) return { t: 'Settled', c: COLORS.slate };
  return n > 0 ? { t: `We owe ${money(n)}`, c: '#B4342B' } : { t: `They owe ${money(-n)}`, c: '#2C6E4A' };
}
function BalancesCard({ data }) {
  const parties = data?.parties || [];
  const t = data?.totals || {};
  return (
    <Card>
      <p className="font-bold text-ink">Who owes whom</p>
      <p className="text-xs text-muted mb-3">Team, roster, sources and partners. This period ({data?.period?.from} to {data?.period?.to}) and all time, not settled.</p>
      <div className="grid grid-cols-2 gap-2 mb-3">
        <div className="rounded-xl border border-hairline p-2">
          <p className="text-[11px] text-muted uppercase">This period</p>
          <p className="text-sm font-semibold" style={{ color: '#B4342B' }}>We owe {money(t.we_owe_period)}</p>
          <p className="text-sm font-semibold" style={{ color: '#2C6E4A' }}>Owed to us {money(t.they_owe_period)}</p>
        </div>
        <div className="rounded-xl border border-hairline p-2">
          <p className="text-[11px] text-muted uppercase">All time</p>
          <p className="text-sm font-semibold" style={{ color: '#B4342B' }}>We owe {money(t.we_owe_all_time)}</p>
          <p className="text-sm font-semibold" style={{ color: '#2C6E4A' }}>Owed to us {money(t.they_owe_all_time)}</p>
        </div>
      </div>
      {parties.length === 0 ? <p className="text-sm text-muted">Everyone is settled.</p> : (
        <div className="divide-y divide-hairline">
          {parties.map(p => {
            const per = owedText(Number(p.period)); const all = owedText(Number(p.all_time));
            return (
              <div key={`${p.type}-${p.id}`} className="py-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{p.name}</p>
                  <p className="text-[11px] text-muted">{TYPE_LABEL[p.type] || p.type}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-sm font-semibold" style={{ color: all.c }}>{all.t}</p>
                  <p className="text-[11px]" style={{ color: per.c }}>Period: {per.t}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

export default function PayrollOverviewTab({ summary, canWrite, onBonus, onDeduct, onSettings, onKeepMoved }) {
  const totals = summary?.totals || {};
  const techs = summary?.techs || [];
  const [unpaid, setUnpaid] = useState({});
  useEffect(() => {
    api.get('/payroll/unpaid').then(r => setUnpaid(Object.fromEntries((r.data || []).map(u => [u.id, num(u.unpaid_balance)])))).catch(() => {});
  }, [summary]);
  // David's 102 D (item 16): every party's unsettled balance, this period and all time.
  const { can, canDo } = useAuth();
  const showBalances = can('reports', 'view') && canDo('financial_reports');
  const [balances, setBalances] = useState(null);
  useEffect(() => {
    if (!showBalances || !summary?.period?.from) return;
    api.get('/reports/balances', { params: { from: summary.period.from, to: summary.period.to } })
      .then(r => setBalances(r.data)).catch(() => setBalances(null));
  }, [summary, showBalances]);

  return (
    <div className="space-y-3">
      {!summary?.own_only && (<Card metric>
        <p className="font-bold text-ink mb-3">Company Overview</p>
        <div className="grid grid-cols-3 gap-2">
          <FinStat label="Total Sales" value={money(totals.total_sales)} color={COLORS.blue} />
          <FinStat label="Material" value={`-${money(totals.total_material)}`} color={COLORS.slate} />
          {/* David's 102: only with "See source rates" (the server leaves it out otherwise) */}
          {totals.total_source_cost !== undefined && <FinStat label="Source Cost" value={`-${money(totals.total_source_cost)}`} color={COLORS.orange} />}
        </div>
        <div className="border-t border-hairline my-3" />
        <div className="grid grid-cols-3 gap-2">
          <FinStat label="Tech Payout" value={money(totals.total_tech_cost)} color={COLORS.purple} />
          <FinStat label="Company Profit" value={money(totals.total_company_profit)} color={COLORS.green} />
          <FinStat label="Jobs" value={String(num(totals.total_jobs))} color={COLORS.slate} />
        </div>
      </Card>)}

      {balances && !summary?.own_only && <BalancesCard data={balances} />}

      <p className="font-bold text-ink pt-1">{summary?.own_only ? 'My Pay' : 'Technician Payroll'}</p>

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
            onKeepMoved={onKeepMoved}
            unpaid={unpaid[t.id] ?? null}
          />
        ))
      )}
    </div>
  );
}
