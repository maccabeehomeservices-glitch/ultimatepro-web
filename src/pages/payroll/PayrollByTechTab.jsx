import { useNavigate } from 'react-router-dom';
import { ChevronRight, Users } from 'lucide-react';
import { Card, Avatar, Button, EmptyState } from '../../components/ui';
import { num, money, COLORS, actorType, actorReportPath, actorName } from './payrollShared';

// Android PayrollScreens.kt ByTechTab: every payroll/summary actor (team, roster, source),
// each opening its per-actor reference report.
function subtitle(t) {
  const type = actorType(t);
  const pct = Math.trunc(num(t.commission_pct));
  if (type === 'source') return `Source, ${pct}% allocation`;
  if (type === 'roster') return `Roster, Commission ${pct}%`;
  if (num(t.hourly_rate) > 0 && num(t.commission_pct) === 0) return `Hourly @ ${money(t.hourly_rate)}/hr`;
  return `Commission ${pct}%`;
}

export default function PayrollByTechTab({ summary }) {
  const navigate = useNavigate();
  const techs = summary?.techs || [];
  if (techs.length === 0) {
    return <EmptyState icon={Users} title="No completed jobs in this period" />;
  }

  return (
    <div className="space-y-2">
      <p className="text-[12px] text-muted">Open an actor to see their full reference report</p>
      {(techs || []).map((t, i) => {
        const name = actorName(t);
        const balance = num(t.balance_owed);
        const path = actorReportPath(t);
        return (
          <Card key={`${actorType(t)}-${t.id || i}`} className="!p-3">
            <div className="flex items-center gap-3">
              <Avatar name={name} size="md" color={t.color || COLORS.blue} />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-ink truncate">{name}</p>
                <p className="text-[12px] text-muted truncate">{subtitle(t)}</p>
                <p className="text-[12px] text-muted">{num(t.jobs_count)} jobs this period</p>
              </div>
              <div className="text-right flex-shrink-0">
                <p className="font-bold" style={{ color: balance > 0 ? COLORS.green : COLORS.slate }}>{money(balance)}</p>
                <p className="text-[11px] text-muted">owed</p>
              </div>
              <Button
                variant="outlined"
                aria-label={`Open report for ${name}`}
                disabled={!path}
                onClick={() => path && navigate(path)}
                className="!px-2.5 min-w-[44px]"
              >
                <ChevronRight size={18} />
              </Button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
