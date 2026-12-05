import { useState } from 'react';
import { DollarSign } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useGet } from '../hooks/useApi';
import { Card, LoadingSpinner, EmptyState, Button } from '../components/ui';
import { format } from 'date-fns';

function formatCurrency(v) {
  return '$' + Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function methodBadgeClass(method) {
  return ({
    cash: 'bg-green-100 text-green-700',
    check: 'bg-blue-100 text-blue-700',
    credit_card: 'bg-purple-100 text-purple-700',
    ach: 'bg-indigo-100 text-indigo-700',
  }[method] || 'bg-gray-100 text-muted');
}

export default function Payments() {
  const navigate = useNavigate();
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    // QA#32: LOCAL calendar dates (toISOString gave the UTC date, a day ahead in the evening).
    return format(d, 'yyyy-MM-dd');
  });
  const [to, setTo] = useState(() => format(new Date(), 'yyyy-MM-dd'));

  // QA#64: paging (Load more grows the page size 50 at a time; resets when the range changes).
  const [limit, setLimit] = useState(50);
  const url = `/payments?from=${from}&to=${to}&page=1&limit=${limit}`;
  const { data, loading } = useGet(url, [from, to, limit]);
  const payments = data?.payments || (Array.isArray(data) ? data : []);

  return (
    <div className="p-4 max-w-3xl mx-auto">
      <h1 className="text-xl font-bold text-ink mb-4">Payments</h1>

      {/* Date range */}
      <Card className="mb-4">
        <div className="flex gap-3">
          <div className="flex-1">
            <label className="block text-xs font-medium text-muted mb-1">From</label>
            <input
              type="date"
              value={from}
              onChange={(e) => { setFrom(e.target.value); setLimit(50); }}
              className="w-full rounded-xl border border-hairline px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px]"
            />
          </div>
          <div className="flex-1">
            <label className="block text-xs font-medium text-muted mb-1">To</label>
            <input
              type="date"
              value={to}
              onChange={(e) => { setTo(e.target.value); setLimit(50); }}
              className="w-full rounded-xl border border-hairline px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px]"
            />
          </div>
        </div>
      </Card>

      {data?.total_collected !== undefined && (
        <div className="bg-card rounded-xl shadow-sm border border-hairline p-4 mb-4">
          <div className="text-xs font-semibold text-muted uppercase tracking-wider mb-1">Total Collected</div>
          <div className="text-2xl font-bold text-green-600">
            {formatCurrency(data.total_collected || 0)}
          </div>
          <div className="text-xs text-muted mt-1">
            {data.payments?.length || 0} payments · {from} to {to}
          </div>
        </div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : payments.length === 0 ? (
        <EmptyState icon={DollarSign} title="No payments found" description="No payments recorded in this date range." />
      ) : (
        <div className="space-y-2">
          {payments.map((p, i) => (
            <Card key={p.id || p._id || i}>
              <div className="flex items-center justify-between">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-ink truncate">{`${p.cust_first || ''} ${p.cust_last || ''}`.trim() || '-'}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    {p.method && (
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${methodBadgeClass(p.method)}`}>
                        {p.method.replace(/_/g, ' ')}
                      </span>
                    )}
                    <span className="text-xs text-muted">
                      {(p.processed_at || p.created_at) ? format(new Date(p.processed_at || p.created_at), 'MMM d, yyyy') : ''}
                    </span>
                  </div>
                  {p.invoice_id && (
                    <button
                      onClick={() => navigate(`/invoices/${p.invoice_id}`)}
                      className="text-xs text-blue font-medium mt-0.5"
                    >
                      {p.invoice_number || `INV-${(p.invoice_id || '').slice(0,6)}`}
                    </button>
                  )}
                </div>
                <p className="font-bold text-green-600 ml-3">{formatCurrency(p.amount)}</p>
              </div>
            </Card>
          ))}
          {Number(data?.total) > payments.length && (
            <Button variant="outlined" className="w-full" loading={loading} onClick={() => setLimit(l => l + 50)}>
              Load more ({payments.length} of {data.total})
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
