import { useState } from 'react';
import { ChevronDown, ChevronUp, Briefcase } from 'lucide-react';
import { Card, Avatar, Button, Badge, EmptyState, LoadingSpinner } from '../../components/ui';
import { num, money, fmtReportDate, COLORS, MiniStat } from './payrollShared';
import { useAuth } from '../../hooks/useAuth';

// Android PayrollScreens.kt JobReportTab + JobReportCard (GET /payroll/job-report).
// David's 102: the job source and Source Cost show only with "See source rates" (the server strips them too).
function JobReportCard({ job, seeSource }) {
  const [expanded, setExpanded] = useState(false);
  const addr = [job.address, job.city, job.state].filter((s) => s && String(s).trim()).join(', ');
  const breakdown = [
    ['Gross Sale', num(job.total_sale)],
    ['Material Cost', -num(job.material_cost)],
    ['Net Profit', num(job.net_profit)],
    ...(seeSource ? [['Source Cost', -num(job.source_cost)]] : []),
    ['Tech Profit', num(job.tech_profit)],
    ['Company Profit', num(job.company_profit)],
  ];
  const rowColor = (label, v) => {
    if (label === 'Company Profit') return COLORS.green;
    if (label === 'Tech Profit') return COLORS.purple;
    if (v < 0) return COLORS.red;
    return undefined;
  };

  return (
    <Card className="!p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-bold text-muted">{job.job_number}</span>
        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          {seeSource && job.job_source && <Badge label={job.job_source} />}
          {job.earning_paid && <Badge status="paid" label="Paid" />}
          <span className="text-[12px] text-muted">{fmtReportDate(job.job_date)}</span>
        </div>
      </div>

      <p className="font-semibold text-ink mt-1">{job.customer_name}</p>
      {addr && <p className="text-[12px] text-muted truncate">{addr}</p>}
      {job.tech_name && (
        <div className="flex items-center gap-1.5 mt-1">
          <Avatar name={job.tech_name} size="sm" color={job.tech_color || COLORS.blue} />
          <span className="text-[12px] text-muted">{job.tech_name}</span>
        </div>
      )}

      <div className="grid grid-cols-4 gap-2 mt-2">
        <MiniStat label="Sale" value={money(job.total_sale)} color={COLORS.blue} />
        <MiniStat label="Material" value={money(job.material_cost)} color={COLORS.slate} />
        <MiniStat label="Tech" value={money(job.tech_profit)} color={COLORS.purple} />
        <MiniStat label="Company" value={money(job.company_profit)} color={COLORS.green} />
      </div>

      {expanded && (
        <div className="mt-3 pt-2 border-t border-hairline space-y-0.5">
          {breakdown.map(([label, v]) => (
            <div key={label} className="flex justify-between text-[13px]">
              <span className="text-muted">{label}</span>
              <span className="font-medium text-ink" style={{ color: rowColor(label, v) }}>
                {(v < 0 ? '-' : '') + money(Math.abs(v))}
              </span>
            </div>
          ))}
          {job.pay_type === 'hourly' && num(job.hours_worked) > 0 && (
            <p className="text-[12px] text-muted pt-1">{num(job.hours_worked).toFixed(2)} hours worked (hourly)</p>
          )}
          {job.invoice_number && <p className="text-[12px] text-muted">Invoice: {job.invoice_number}</p>}
        </div>
      )}

      <Button variant="outlined" className="w-full mt-2" onClick={() => setExpanded((e) => !e)}>
        {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        {expanded ? 'Hide breakdown' : 'Show breakdown'}
      </Button>
    </Card>
  );
}

export default function PayrollJobReportTab({ report, loading }) {
  const { canDo } = useAuth();
  const seeSource = canDo('see_source_rates');
  if (loading) return <LoadingSpinner />;
  const jobs = report?.jobs || [];
  const totals = report?.totals || {};

  return (
    <div className="space-y-2">
      <Card metric className="!p-3">
        <p className="font-bold text-[14px] text-ink mb-2">{jobs.length} Jobs</p>
        <div className={`grid grid-cols-3 gap-2 ${seeSource ? 'sm:grid-cols-5' : 'sm:grid-cols-4'}`}>
          <MiniStat label="Sales" value={money(totals.total_sales)} color={COLORS.blue} />
          <MiniStat label="Material" value={money(totals.total_material)} color={COLORS.slate} />
          {seeSource && <MiniStat label="Source" value={money(totals.total_source_cost)} color={COLORS.orange} />}
          <MiniStat label="Tech" value={money(totals.total_tech_profit)} color={COLORS.purple} />
          <MiniStat label="Company" value={money(totals.total_company_profit)} color={COLORS.green} />
        </div>
      </Card>

      {jobs.length === 0 ? (
        <EmptyState icon={Briefcase} title="No completed jobs in this period" />
      ) : (
        (jobs || []).map((job, i) => <JobReportCard key={`${job.job_id}-${i}`} job={job} seeSource={seeSource} />)
      )}
    </div>
  );
}
