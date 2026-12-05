import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calculator, Check } from 'lucide-react';
import { UpBack } from '../../components/ui/icons';
import { Card, Button, Input, Select } from '../../components/ui';
import { useSnackbar } from '../../components/ui/Snackbar';
import { payrollExtraApi } from '../../lib/api-payroll-extra';
import { num, money, COLORS } from './payrollShared';

// Profit Simulator. Mirrors Android ProfitSimulatorScreen.kt: same inputs, same
// POST /payroll/simulate body, same result card (renders response.breakdown only).

const SCENARIOS = {
  company_supplied: ['Company Supplies Materials', COLORS.blue],
  tech_reimbursed: ['Tech Gets Reimbursed', COLORS.orange],
  tech_keeps_markup: ['Tech Keeps Markup', COLORS.purple],
  sub_gross_pct: ['Subcontractor', COLORS.slate],
};

const parseNum = (s) => {
  if (s === '' || s == null) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
};

function ResultTile({ label, value, color }) {
  return (
    <div className="flex flex-col items-center text-center min-w-0">
      <span className="font-bold text-[18px]" style={{ color }}>{value}</span>
      <span className="text-[11px] text-muted">{label}</span>
    </div>
  );
}

function SimulatorResultCard({ r }) {
  const scenario = r.scenario || 'unknown';
  const [scenarioLabel, scenarioColor] = SCENARIOS[scenario] || [scenario, COLORS.blue];
  const d = (k) => num(r[k]);

  const rows = [['Gross Job Total', d('gross_job_total')]];
  if (d('material_cost') > 0) rows.push(['Material Cost', -d('material_cost')]);
  if (scenario === 'tech_keeps_markup' && d('markup_kept') > 0) rows.push(['Markup Kept by Tech', d('markup_kept')]);
  if (scenario !== 'sub_gross_pct') rows.push(['Net Profit', d('net_profit')]);
  if (d('source_cost') > 0) rows.push(['Source Cost', -d('source_cost')]);
  rows.push(['Tech Commission', d('tech_profit')]);
  if (d('tech_reimbursement') > 0) rows.push(['+ Reimbursement', d('tech_reimbursement')]);
  rows.push(['Company Profit', d('company_profit')]);

  const rowColor = (label, v) => {
    if (label === 'Company Profit') return COLORS.green;
    if (label.includes('Tech')) return COLORS.purple;
    if (label.includes('Reimbursement')) return COLORS.orange;
    if (v < 0) return COLORS.red;
    return undefined;
  };

  return (
    <div className="bg-card rounded-[14px] p-4 border-2" style={{ borderColor: `${scenarioColor}66` }}>
      <div className="flex items-center gap-2">
        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: scenarioColor }} />
        <span className="font-bold" style={{ color: scenarioColor }}>{scenarioLabel}</span>
      </div>
      {r.description && <p className="text-[13px] text-muted mt-1.5">{r.description}</p>}

      <div className="border-t border-hairline my-3" />
      <div className="grid grid-cols-3 gap-2">
        <ResultTile label="Tech Gets" value={money(d('total_tech_payout'))} color={COLORS.purple} />
        <ResultTile label="Company Gets" value={money(d('company_profit'))} color={COLORS.green} />
        <ResultTile label="Source Cost" value={money(d('source_cost'))} color={COLORS.orange} />
      </div>
      <div className="border-t border-hairline my-3" />

      <div className="space-y-1">
        {rows.map(([label, v]) => {
          const summary = label === 'Company Profit' || label === 'Net Profit';
          return (
            <div key={label} className={`flex justify-between ${summary ? 'text-[15px]' : 'text-[13px]'}`}>
              <span className={`text-ink ${summary ? 'font-semibold' : ''}`}>{label}</span>
              <span className={summary ? 'font-bold' : ''} style={{ color: rowColor(label, v) }}>
                {(v < 0 ? '-' : '') + money(Math.abs(v))}
              </span>
            </div>
          );
        })}
      </div>

      {r.rule_name && <p className="text-[11px] text-muted mt-2">Rule applied: {r.rule_name}</p>}
    </div>
  );
}

export default function ProfitSimulator() {
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();

  const [techs, setTechs] = useState([]);
  const [jobTotal, setJobTotal] = useState('');
  const [materialCost, setMaterialCost] = useState('');
  const [matSellPrice, setMatSellPrice] = useState('');
  const [materialPaidBy, setMaterialPaidBy] = useState('company');
  const [techId, setTechId] = useState('');
  const [jobSource, setJobSource] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    payrollExtraApi.getTechnicians()
      .then((res) => {
        const raw = res.data?.technicians || (Array.isArray(res.data) ? res.data : []);
        setTechs(raw);
      })
      .catch(() => setTechs([]));
  }, []);

  const techOptions = [
    { value: '', label: 'No technician' },
    ...(techs || []).map((t) => {
      const name = `${t.first_name || ''} ${t.last_name || ''}`.trim();
      const pay = num(t.hourly_rate) > 0
        ? `Hourly @ ${money(t.hourly_rate)}/hr`
        : `Commission ${Math.trunc(num(t.commission_pct))}%`;
      return { value: t.id, label: `${name} (${pay})` };
    }),
  ];

  const canCalc = parseNum(jobTotal) != null && !loading;

  async function simulate() {
    if (!canCalc) return;
    setLoading(true);
    setResult(null);
    try {
      const res = await payrollExtraApi.simulate({
        job_total: parseNum(jobTotal),
        material_cost: parseNum(materialCost),
        material_sell_price: parseNum(matSellPrice),
        material_paid_by: materialPaidBy,
        tech_id: techId || null,
        job_source: jobSource.trim() || null,
      });
      setResult(res.data?.breakdown || null);
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Simulation failed', 'error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24">
      <div className="flex items-center gap-3 mb-4">
        <Button variant="outlined" aria-label="Back" onClick={() => navigate('/payroll')} className="!px-2.5 min-w-[44px]">
          <UpBack size={20} />
        </Button>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold text-ink">Profit Simulator</h1>
          <p className="text-[12px] text-muted">Preview the split before a job is completed</p>
        </div>
      </div>

      <Card className="space-y-4 [&_input]:text-[16px] [&_select]:text-[16px]">
        <Input
          label="Job Total ($)"
          type="number"
          value={jobTotal}
          onChange={(e) => setJobTotal(e.target.value)}
          placeholder="e.g. 1000"
        />

        <div>
          <div className="flex gap-3">
            <Input
              label="Material Cost ($)"
              type="number"
              value={materialCost}
              onChange={(e) => setMaterialCost(e.target.value)}
            />
            <Input
              label="Sold At ($)"
              type="number"
              value={matSellPrice}
              onChange={(e) => setMatSellPrice(e.target.value)}
            />
          </div>
          <p className="text-[12px] text-muted mt-1">
            Cost = what was paid. Sold At = what the customer was charged. Leave equal if no markup.
          </p>
        </div>

        <div>
          <p className="text-[12px] font-semibold text-muted mb-1 tracking-wide">WHO PAID FOR MATERIALS?</p>
          <div className="flex gap-2">
            {[['company', 'Company'], ['tech', 'Technician']].map(([v, label]) => {
              const selected = materialPaidBy === v;
              return (
                <Button
                  key={v}
                  variant={selected ? 'success' : 'outlined'}
                  aria-pressed={selected}
                  className={`flex-1 ${selected ? '' : 'opacity-70'}`}
                  onClick={() => setMaterialPaidBy(v)}
                >
                  {selected && <Check size={16} />} {label}
                </Button>
              );
            })}
          </div>
        </div>

        {techs.length > 0 && (
          <div>
            <p className="text-[12px] font-semibold text-muted mb-1 tracking-wide">TECHNICIAN (optional)</p>
            <Select value={techId} onChange={(e) => setTechId(e.target.value)} options={techOptions} />
          </div>
        )}

        <Input
          label="Job Source (optional)"
          value={jobSource}
          onChange={(e) => setJobSource(e.target.value)}
          placeholder="e.g. google, yelp, referral"
        />

        <Button className="w-full min-h-[52px]" onClick={simulate} disabled={!canCalc} loading={loading}>
          {!loading && <Calculator size={18} />} Calculate Split
        </Button>
      </Card>

      {result && (
        <div className="mt-4">
          <SimulatorResultCard r={result} />
        </div>
      )}
    </div>
  );
}
