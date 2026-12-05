// Web twin of Android SecondChanceScreen (ui/phone/PhoneScreens.kt), Android route
// "phone/second-chance". Reached from the Second Chance banner on the Phone hub.
//
// Server: GET /phone/second-chance?status=, PUT /phone/second-chance/:id,
// POST /phone/second-chance/:id/sms (SENDS A REAL TEXT, needs jobs:full; behind a confirm).
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { RotateCcw, Phone as PhoneIcon, MessageSquare } from 'lucide-react';
import { UpBack, UpRefresh } from '../../components/ui/icons';
import { Card, Button, LoadingSpinner, EmptyState, Tabs, Modal, Badge } from '../../components/ui';
import { useSnackbar } from '../../components/ui/Snackbar';
import { useAuth } from '../../hooks/useAuth';
import { formatPhone } from '../../lib/api';
import { phoneExtraApi, phoneErrorMessage, secondChanceSummary, formatWhen, dial } from '../../lib/api-phone-extra';

const TABS = [
  { id: 'new', label: 'New', empty: 'new' },
  { id: 'called_back', label: 'Called', empty: 'called-back' },
  { id: 'booked', label: 'Booked', empty: 'booked' },
  { id: 'lost', label: 'Lost', empty: 'lost' },
];

const REASON_COLOR = { missed: '#DC2626', abandoned: '#F97316' };
// Badge color keys (Badge.jsx): overdue = red, partial = orange, void = slate. Same as Android.
const REASON_BADGE = { missed: 'overdue', abandoned: 'partial' };

const leadName = (lead) => {
  const n = [lead.cust_first, lead.cust_last].filter(Boolean).join(' ').trim();
  return n || formatPhone(lead.from_number) || lead.from_number || 'Unknown';
};

const reasonLabel = (r) => {
  const s = String(r || 'not_booked').replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export default function SecondChance() {
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const { can } = useAuth();
  const [tab, setTab] = useState('new');
  const [leads, setLeads] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [smsLead, setSmsLead] = useState(null);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await phoneExtraApi.getSecondChanceLeads(tab);
      setLeads(res.data?.leads || []);
      setStats(res.data?.stats || null);
    } catch (err) {
      setError(phoneErrorMessage(err, 'Could not load Second Chance leads'));
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => { load(); }, [load]);

  async function updateStatus(lead, status) {
    setBusyId(lead.id);
    try {
      await phoneExtraApi.updateSecondChanceLead(lead.id, { status });
    } catch (err) {
      showSnack(phoneErrorMessage(err, 'Could not update lead'), 'error');
    } finally {
      setBusyId(null);
      load();
    }
  }

  // Android: Call opens the dialer and marks the lead called_back.
  function handleCall(lead) {
    dial(lead.from_number);
    updateStatus(lead, 'called_back');
  }

  function openSms(lead) {
    if (!can('jobs', 'full')) {
      showSnack('You need full Jobs access to send texts', 'error');
      return;
    }
    setSmsLead(lead);
  }

  async function confirmSms() {
    if (!smsLead) return;
    setSending(true);
    try {
      await phoneExtraApi.sendSecondChanceSms(smsLead.id);
      showSnack('Text sent');
      setSmsLead(null);
    } catch (err) {
      showSnack(phoneErrorMessage(err, 'Could not send text'), 'error');
    } finally {
      setSending(false);
      load();
    }
  }

  const sc = secondChanceSummary(stats);
  const statCards = [
    { label: 'Total', value: sc.total },
    { label: 'Called Back', value: sc.called },
    { label: 'Booked', value: sc.booked },
    { label: 'Recovery', value: sc.recovery !== null ? `${Math.round(sc.recovery)}%` : '0%' },
  ];
  const emptyWord = TABS.find((t) => t.id === tab)?.empty || tab;

  return (
    <div className="p-4 max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2 min-w-0">
          <Button variant="outlined" onClick={() => navigate(-1)} aria-label="Back">
            <UpBack size={18} className="text-pearl-brass" />
          </Button>
          <h1 className="text-xl font-bold text-ink truncate">Second Chance Leads</h1>
        </div>
        <Button variant="outlined" onClick={load} loading={loading} aria-label="Refresh">
          {!loading && <UpRefresh size={18} className="text-pearl-brass" />}
          <span className="hidden sm:inline">Refresh</span>
        </Button>
      </div>

      <div className="grid grid-cols-4 gap-2 mb-3">
        {statCards.map((s) => (
          <Card key={s.label} metric className="!p-2 text-center">
            <p className="font-bold text-[18px] text-ink">{s.value}</p>
            <p className="text-[11px] text-muted leading-tight">{s.label}</p>
          </Card>
        ))}
      </div>

      <Tabs tabs={TABS} active={tab} onChange={setTab} />

      <div className="mt-4">
        {loading ? <LoadingSpinner /> : error ? (
          <EmptyState icon={RotateCcw} title="Could not load leads" description={error}
            action={<Button variant="outlined" onClick={load}>Try again</Button>} />
        ) : (leads || []).length === 0 ? (
          <EmptyState icon={RotateCcw} title={`No ${emptyWord} leads`} />
        ) : (
          <div className="space-y-2">
            {(leads || []).map((lead) => {
              const color = REASON_COLOR[lead.reason] || '#6B7280';
              const actionable = lead.status === 'new' || lead.status === 'assigned';
              const busy = busyId === lead.id;
              return (
                <Card key={lead.id}>
                  <div className="flex items-center gap-2">
                    <RotateCcw size={20} style={{ color }} className="flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-ink truncate">{leadName(lead)}</p>
                      <p className="text-xs text-muted">{formatPhone(lead.from_number) || lead.from_number}</p>
                    </div>
                    <Badge status={REASON_BADGE[lead.reason] || 'void'} label={reasonLabel(lead.reason)} />
                  </div>
                  {lead.call_date && (
                    <p className="text-xs text-muted mt-1">Call on {formatWhen(lead.call_date)}</p>
                  )}
                  {actionable && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
                      <Button variant="outlined" onClick={() => handleCall(lead)} disabled={busy}>
                        <PhoneIcon size={16} className="text-pearl-brass" /> Call
                      </Button>
                      <Button variant="outlined" onClick={() => openSms(lead)} disabled={busy}>
                        <MessageSquare size={16} className="text-pearl-brass" /> SMS
                      </Button>
                      <Button variant="success" onClick={() => updateStatus(lead, 'booked')} disabled={busy}>
                        Booked
                      </Button>
                      <Button variant="danger" onClick={() => updateStatus(lead, 'lost')} disabled={busy}>
                        Lost
                      </Button>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Modal isOpen={!!smsLead} onClose={() => { if (!sending) setSmsLead(null); }} title="Send a text?">
        <p className="text-sm text-ink mb-2">
          This sends a real text message to{' '}
          <span className="font-semibold">{formatPhone(smsLead?.from_number) || smsLead?.from_number}</span>:
        </p>
        <p className="text-sm text-muted bg-background rounded-[11px] p-3 mb-3">
          "Hi, this is [your company]. We noticed you called us recently and we want to make sure we can help!
          Reply or call us back at your convenience and we'll get you taken care of right away."
        </p>
        {smsLead?.status === 'new' && (
          <p className="text-xs text-muted mb-4">The lead will move to Called.</p>
        )}
        <div className="flex gap-3">
          <Button variant="outlined" className="flex-1" onClick={() => setSmsLead(null)} disabled={sending}>Cancel</Button>
          <Button className="flex-1" onClick={confirmSms} loading={sending}>Send text</Button>
        </div>
      </Modal>
    </div>
  );
}
