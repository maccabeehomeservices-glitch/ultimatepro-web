import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { Edit, Briefcase, FileText, Receipt, Phone, Mail, Copy, X } from 'lucide-react';
import { UpBack, UpPin, UpMessage, UpSend, UpCheck, UpPlus } from '../components/ui/icons';
import { useGet } from '../hooks/useApi';
import api, { customersApi, formatMoney, formatPhone, formatDateOnly, estimateTotalText } from '../lib/api';
import { Card, Badge, Button, LoadingSpinner, Tabs, EmptyState, Modal, Input, Select } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';
import { format } from 'date-fns';
import BillingAgreementCard from '../components/BillingAgreementCard';
import LocationsCard from '../components/LocationsCard';
import SmsConsentCard from '../components/SmsConsentCard';

const tabList = [
  { id: 'jobs', label: 'Jobs' },
  { id: 'estimates', label: 'Estimates' },
  { id: 'invoices', label: 'Invoices' },
  { id: 'messages', label: 'Messages' },
];

function formatCurrency(v) {
  return '$' + Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function CustomerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { canDo, can } = useAuth();
  // David 2026-12-17: edit customer = the customers permission (Edit own or Full); View only = read only.
  const canEditCustomer = can('customers', 'edit_self');
  const { showSnack } = useSnackbar();
  const { data, loading, refetch } = useGet(`/customers/${id}`);
  const [activeTab, setActiveTab] = useState('jobs');
  // P2.1l Part A: customers are permanent — no delete/archive control here.
  const [addMembershipModal, setAddMembershipModal] = useState(false);
  const [membershipPlanId, setMembershipPlanId] = useState('');
  const [addingMembership, setAddingMembership] = useState(false);
  const [portalCopied, setPortalCopied] = useState(false);

  // Notes
  const [notes, setNotes] = useState('');
  const [notesSaving, setNotesSaving] = useState(false);

  // Contacts management
  const [addPhoneInput, setAddPhoneInput] = useState('');
  const [addEmailInput, setAddEmailInput] = useState('');
  const [showAddPhone, setShowAddPhone] = useState(false);
  const [showAddEmail, setShowAddEmail] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const { data: contactsData, refetch: refetchContacts } = useGet(`/customers/${id}/contacts`);
  const contacts = contactsData?.contacts || (Array.isArray(contactsData) ? contactsData : []);
  // QA#113: the primary phone/email are the customer's own fields; the server refuses to delete
  // primary rows, so only the extra (non-primary) rows are listed here, same as Android.
  const extraContacts = contacts.filter(c => !c.is_primary);

  // Messages state
  const [messages, setMessages] = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [convId, setConvId] = useState(null);
  const [messageBody, setMessageBody] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const messagesEndRef = useRef(null);

  const [stats, setStats] = useState(null);
  useEffect(() => {
    if (id) {
      customersApi.getStats(id)
        .then(r => setStats(r.data?.stats || r.data))
        .catch(() => {});
    }
  }, [id]);

  const customer = data?.customer || data;

  const { data: jobsData, loading: jobsLoading } = useGet(
    activeTab === 'jobs' ? `/jobs?customer_id=${id}` : null, [activeTab, id]
  );
  const { data: estimatesData, loading: estimatesLoading } = useGet(
    activeTab === 'estimates' ? `/estimates?customer_id=${id}` : null, [activeTab, id]
  );
  const { data: invoicesData, loading: invoicesLoading } = useGet(
    activeTab === 'invoices' ? `/invoices?customer_id=${id}` : null, [activeTab, id]
  );
  const { data: membershipsData, refetch: refetchMemberships } = useGet(`/memberships/customer/${id}`);
  const { data: plansData } = useGet('/memberships/plans');

  const memberships = membershipsData?.memberships || (Array.isArray(membershipsData) ? membershipsData : []);
  const plans = plansData?.plans || (Array.isArray(plansData) ? plansData : []);

  // Sync notes from customer
  useEffect(() => {
    if (customer?.notes != null) setNotes(customer.notes || '');
  }, [customer?.id]);

  // Load messages when tab = 'messages'
  useEffect(() => {
    if (activeTab !== 'messages' || !id) return;
    setMessagesLoading(true);
    api.get(`/sms/customer/${id}/messages`)
      .then(res => {
        const msgs = res.data?.messages || (Array.isArray(res.data) ? res.data : []);
        setMessages(msgs);
        // Mirror Android: derive convId from the first message object (the bare-array
        // response carries no top-level conversation_id). Empty thread → null → composer hidden.
        setConvId(msgs[0]?.conversation_id ?? null);
      })
      .catch(() => setMessages([]))
      .finally(() => setMessagesLoading(false));
  }, [activeTab, id]);

  // Auto-scroll messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);


  async function handleNotesBlur() {
    if (!customer || notes === (customer.notes || '')) return;
    setNotesSaving(true);
    try {
      await api.put(`/customers/${id}`, { notes }); // QA#86: send only the changed field
      showSnack('Notes saved', 'success');
      refetch();
    } catch {
      showSnack('Failed to save notes', 'error');
    } finally {
      setNotesSaving(false);
    }
  }

  // QA#75 (2026-12-11): same actions as Android's membership menu.
  const [memMenu, setMemMenu] = useState(null);
  const [memBusy, setMemBusy] = useState(false);
  const [memConfirmRemove, setMemConfirmRemove] = useState(false);
  async function memAction(kind) {
    if (!memMenu) return;
    setMemBusy(true);
    try {
      if (kind === 'next') { await api.post(`/memberships/${memMenu.id}/create-next-job`, {}); showSnack('Next job scheduled', 'success'); }
      else if (kind === 'remove') { await api.delete(`/memberships/${memMenu.id}`); showSnack('Membership removed', 'success'); }
      else { await api.put(`/memberships/${memMenu.id}`, { status: kind }); showSnack(kind === 'active' ? 'Membership reactivated' : kind === 'paused' ? 'Membership paused' : 'Membership cancelled', 'success'); }
      setMemMenu(null);
      refetchMemberships();
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Could not update the membership', 'error');
    } finally {
      setMemBusy(false);
    }
  }

  async function handleAddMembership() {
    if (!membershipPlanId) { showSnack('Select a plan', 'error'); return; }
    setAddingMembership(true);
    try {
      await api.post(`/memberships/customer/${id}`, { plan_id: membershipPlanId, start_date: new Date().toISOString().slice(0, 10) });
      showSnack('Membership added', 'success');
      setAddMembershipModal(false);
      setMembershipPlanId('');
      refetchMemberships();
    } catch {
      showSnack('Failed to add membership', 'error');
    } finally {
      setAddingMembership(false);
    }
  }

  async function handleAddContact(type, value) {
    if (!value.trim()) return;
    setSavingContact(true);
    try {
      await api.post(`/customers/${id}/contacts`, { type, value: value.trim(), label: type === 'phone' ? 'mobile' : 'email' });
      if (type === 'phone') { setAddPhoneInput(''); setShowAddPhone(false); }
      else { setAddEmailInput(''); setShowAddEmail(false); }
      refetchContacts();
    } catch {
      showSnack('Failed to add contact', 'error');
    } finally {
      setSavingContact(false);
    }
  }

  async function handleDeleteContact(contactId) {
    try {
      await api.delete(`/customers/contacts/${contactId}`);
      refetchContacts();
    } catch {
      showSnack('Failed to delete contact', 'error');
    }
  }

  async function handleSendMessage(e) {
    e.preventDefault();
    if (!messageBody.trim() || !convId) return;
    setSendingMsg(true);
    try {
      await api.post(`/sms/conversations/${convId}/send`, { message: messageBody });
      setMessageBody('');
      const res = await api.get(`/sms/customer/${id}/messages`);
      setMessages(res.data?.messages || (Array.isArray(res.data) ? res.data : []));
    } catch {
      showSnack('Failed to send message', 'error');
    } finally {
      setSendingMsg(false);
    }
  }

  function handleCopyPortal(url) {
    navigator.clipboard.writeText(url).then(() => {
      setPortalCopied(true);
      setTimeout(() => setPortalCopied(false), 2000);
    });
  }

  function handleNavigate() {
    const addr = [customer?.address, customer?.city, customer?.state, customer?.zip].filter(Boolean).join(', ');
    if (!addr) return;
    window.open('https://maps.google.com/?q=' + encodeURIComponent(addr), '_blank');
  }

  if (loading) return <LoadingSpinner fullPage />;
  if (!customer) return <div className="p-4 text-muted">Customer not found.</div>;

  const name = `${customer.first_name || ''} ${customer.last_name || ''}`.trim() || customer.name || 'Customer';
  const jobs = jobsData?.jobs || (Array.isArray(jobsData) ? jobsData : []);
  const estimates = estimatesData?.estimates || (Array.isArray(estimatesData) ? estimatesData : []);
  const invoices = invoicesData?.invoices || (Array.isArray(invoicesData) ? invoicesData : []);

  const portalUrl = customer.portal_token
    ? `${import.meta.env.VITE_API_URL?.replace('/api', '') || ''}/portal/${customer.portal_token}`
    : null;

  const hasAddress = customer.address || customer.city;

  return (
    <div className="p-4 max-w-3xl mx-auto pb-8">
      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <button onClick={() => navigate(-1)} className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
          <UpBack size={20} />
        </button>
        <h1 className="font-bold text-ink text-lg flex-1 truncate">{name}</h1>
        {canDo('create_jobs') && <button
          onClick={() => navigate('/jobs/new', { state: { customer: { id, name } } })}
          className="p-2 rounded-xl hover:bg-blue-50 min-h-[44px] min-w-[44px] flex items-center justify-center text-blue"
          title="Add Job"
        >
          <UpPlus size={20} />
        </button>}
        {canEditCustomer && <button onClick={() => navigate(`/customers/${id}/edit`)} className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
          <Edit size={20} />
        </button>}
        {/* P2.1l Part A: no delete/archive — customers are permanent. */}
      </div>

      {/* Stats Card */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          <div className="bg-card rounded-xl p-3 border border-hairline shadow-sm text-center">
            <div className="text-2xl font-bold text-blue">{stats.total_jobs || 0}</div>
            <div className="text-xs text-muted">Total Jobs</div>
          </div>
          <div className="bg-card rounded-xl p-3 border border-hairline shadow-sm text-center">
            <div className="text-2xl font-bold text-green-600">{formatMoney(stats.total_spent || 0)}</div>
            <div className="text-xs text-muted">Total Revenue</div>
          </div>
          <div className="bg-card rounded-xl p-3 border border-hairline shadow-sm text-center">
            <div className="text-2xl font-bold text-amber-600">{stats.open_estimates || 0}</div>
            <div className="text-xs text-muted">Open Estimates</div>
          </div>
          <div className="bg-card rounded-xl p-3 border border-hairline shadow-sm text-center">
            <div className="text-2xl font-bold text-red-600">{formatMoney(stats.outstanding || 0)}</div>
            <div className="text-xs text-muted">Outstanding</div>
          </div>
        </div>
      )}

      {/* Info Card */}
      <Card className="mb-4">
        <div className="space-y-2">
          {customer.customer_type && (
            <Badge status={customer.customer_type} label={customer.customer_type} />
          )}
          {customer.type === 'commercial' && <Badge status="sent" label="Business" />}
          {customer.type === 'commercial' && customer.contact_name && (
            <p className="text-sm text-ink"><span className="text-muted">Contact:</span> {customer.contact_name}</p>
          )}
          {customer.type === 'commercial' && customer.tax_id && (
            <p className="text-sm text-ink"><span className="text-muted">Tax ID:</span> {customer.tax_id}</p>
          )}
          {customer.phone && (
            <div className="flex items-center gap-2 text-sm text-ink">
              <Phone size={14} className="text-muted" />
              {formatPhone(customer.phone)}
            </div>
          )}
          {(customer.extra_phones || []).map((ph, i) => ph ? (
            <div key={i} className="flex items-center gap-2 text-sm text-ink">
              <Phone size={14} className="text-muted" />
              {ph}
            </div>
          ) : null)}
          {customer.email && (
            <div className="flex items-center gap-2 text-sm text-ink">
              <Mail size={14} className="text-muted" />
              {customer.email}
            </div>
          )}
          {(customer.extra_emails || []).map((em, i) => em ? (
            <div key={i} className="flex items-center gap-2 text-sm text-ink">
              <Mail size={14} className="text-muted" />
              {em}
            </div>
          ) : null)}
        </div>
      </Card>

      {/* Additional Contacts */}
      {(contacts.length > 0 || true) && (
        <Card className="mb-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs text-muted font-medium uppercase">Additional Contacts</p>
          </div>
          {extraContacts.filter(c => c.type === 'phone').length > 0 && (
            <div className="mb-2">
              {extraContacts.filter(c => c.type === 'phone').map(c => (
                <div key={c.id} className="flex items-center gap-2 py-1">
                  <Phone size={14} className="text-muted flex-shrink-0" />
                  <span className="text-sm text-ink flex-1">{formatPhone(c.value)}{c.label && <span className="ml-2 text-xs px-1.5 py-0.5 rounded-full bg-background border border-hairline text-muted capitalize">{c.label}</span>}</span>
                  {canEditCustomer && <button onClick={() => handleDeleteContact(c.id)} className="p-1 text-muted hover:text-red-500 min-h-[32px] min-w-[32px] flex items-center justify-center">
                    <X size={14} />
                  </button>}
                </div>
              ))}
            </div>
          )}
          {!canEditCustomer ? null : showAddPhone ? (
            // David 2026-12-17: on phone web this row pushed the page wider; input gets its own line.
            <div className="flex flex-wrap gap-2 mb-2 min-w-0">
              <input
                type="tel"
                value={addPhoneInput}
                onChange={e => setAddPhoneInput(e.target.value)}
                placeholder="+1 (555) 000-0000 or paste multiple"
                className="w-full min-w-0 basis-full rounded-xl border border-hairline px-3 py-2 text-base min-h-[44px] focus:outline-none focus:ring-2 focus:ring-blue"
                autoFocus
                onKeyDown={e => { if (e.key === 'Enter') handleAddContact('phone', addPhoneInput); if (e.key === 'Escape') setShowAddPhone(false); }}
                onPaste={e => {
                  const text = e.clipboardData.getData('text');
                  const parts = text.split(/[,/\n;]+/).map(s => s.trim()).filter(Boolean);
                  if (parts.length > 1) {
                    e.preventDefault();
                    parts.forEach(v => handleAddContact('phone', v));
                    setShowAddPhone(false);
                  }
                }}
              />
              <Button onClick={() => handleAddContact('phone', addPhoneInput)} disabled={savingContact || !addPhoneInput.trim()}>Add</Button>
              <Button variant="ghost-muted" onClick={() => setShowAddPhone(false)}>Cancel</Button>
            </div>
          ) : (
            <Button variant="ghost" onClick={() => setShowAddPhone(true)} className="mb-2">
              <UpPlus size={14} /> Add Phone
            </Button>
          )}
          {extraContacts.filter(c => c.type === 'email').length > 0 && (
            <div className="mb-2">
              {extraContacts.filter(c => c.type === 'email').map(c => (
                <div key={c.id} className="flex items-center gap-2 py-1">
                  <Mail size={14} className="text-muted flex-shrink-0" />
                  <span className="text-sm text-ink flex-1">{c.value}{c.label && <span className="ml-2 text-xs px-1.5 py-0.5 rounded-full bg-background border border-hairline text-muted capitalize">{c.label}</span>}</span>
                  {canEditCustomer && <button onClick={() => handleDeleteContact(c.id)} className="p-1 text-muted hover:text-red-500 min-h-[32px] min-w-[32px] flex items-center justify-center">
                    <X size={14} />
                  </button>}
                </div>
              ))}
            </div>
          )}
          {!canEditCustomer ? null : showAddEmail ? (
            <div className="flex flex-wrap gap-2 min-w-0">
              <input
                type="email"
                value={addEmailInput}
                onChange={e => setAddEmailInput(e.target.value)}
                placeholder="email@example.com or paste multiple"
                className="w-full min-w-0 basis-full rounded-xl border border-hairline px-3 py-2 text-base min-h-[44px] focus:outline-none focus:ring-2 focus:ring-blue"
                autoFocus
                onKeyDown={e => { if (e.key === 'Enter') handleAddContact('email', addEmailInput); if (e.key === 'Escape') setShowAddEmail(false); }}
                onPaste={e => {
                  const text = e.clipboardData.getData('text');
                  const parts = text.split(/[,/\n;]+/).map(s => s.trim()).filter(Boolean);
                  if (parts.length > 1) {
                    e.preventDefault();
                    parts.forEach(v => handleAddContact('email', v));
                    setShowAddEmail(false);
                  }
                }}
              />
              <Button onClick={() => handleAddContact('email', addEmailInput)} disabled={savingContact || !addEmailInput.trim()}>Add</Button>
              <Button variant="ghost-muted" onClick={() => setShowAddEmail(false)}>Cancel</Button>
            </div>
          ) : (
            <Button variant="ghost" onClick={() => setShowAddEmail(true)}>
              <UpPlus size={14} /> Add Email
            </Button>
          )}
        </Card>
      )}

      {/* Address card with Navigate */}
      {hasAddress && (
        <Card className="mb-4">
          <div className="flex items-start gap-3">
            <UpPin size={18} className="text-blue mt-0.5 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-xs text-muted font-medium uppercase mb-0.5">{customer.type === 'commercial' ? 'HQ / Billing Address' : 'Address'}</p>
              <p className="text-sm text-ink">
                {[customer.address, customer.city, customer.state, customer.zip].filter(Boolean).join(', ')}
              </p>
            </div>
            <Button variant="ghost" onClick={handleNavigate}>
              Navigate
            </Button>
          </div>
        </Card>
      )}

      {/* Memberships card */}
      <Card className="mb-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs text-muted font-medium uppercase">Memberships</p>
          <Button variant="ghost" onClick={() => setAddMembershipModal(true)}>
            <UpPlus size={14} /> Add
          </Button>
        </div>
        {memberships.length === 0 ? (
          <p className="text-sm text-muted">No active memberships.</p>
        ) : (
          <div className="space-y-2">
            {memberships.map((m, i) => (
              <div key={m.id || i} className="flex items-center justify-between">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-ink">{m.plan_name || 'Membership'}</p>
                  <p className="text-xs text-muted capitalize">{String(m.plan_frequency || 'monthly').replace(/_/g, ' ')} · ${Number(m.plan_price || 0).toFixed(2)}</p>
                  {m.next_job_date && (
                    <p className="text-xs text-muted">Next: {formatDateOnly(m.next_job_date)}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Badge status={m.status || 'active'} label={m.status || 'active'} />
                  <Button variant="outlined" onClick={() => { setMemMenu(m); setMemConfirmRemove(false); }}>Manage</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* David's 112: a business account's sites */}
      {customer.type === 'commercial' && <LocationsCard customerId={id} />}

      {/* David's 110: business billing agreement (terms, signing, balance) */}
      <BillingAgreementCard customerId={id} customerEmail={customer.email} />

      {/* Texting consent record (shown only when texting registration is switched on) */}
      <SmsConsentCard customerId={id} />

      {/* Notes card */}
      <Card className="mb-4">
        <p className="text-xs text-muted font-medium uppercase mb-2">
          Notes {notesSaving && <span className="text-blue ml-1">saving...</span>}
        </p>
        <textarea
          value={notes}
          onChange={e => setNotes(e.target.value)}
          onBlur={handleNotesBlur}
          readOnly={!canEditCustomer}
          placeholder={canEditCustomer ? "Add customer notes..." : "No notes"}
          rows={3}
          className="w-full text-sm text-ink resize-none focus:outline-none bg-transparent placeholder-muted"
        />
      </Card>

      {/* Customer Portal */}
      {portalUrl && (
        <Card className="mb-4 border border-blue bg-blue-50">
          <p className="text-xs font-semibold text-blue uppercase mb-2">Customer Portal</p>
          <p className="text-xs text-blue truncate mb-3">{portalUrl}</p>
          <div className="flex gap-2 flex-wrap">
            <Button
              variant="ghost"
              onClick={() => handleCopyPortal(portalUrl)}
            >
              {portalCopied ? <UpCheck size={14} /> : <Copy size={14} />}
              {portalCopied ? 'Copied' : 'Copy Link'}
            </Button>
            {typeof navigator !== 'undefined' && navigator.share && (
              <Button
                variant="ghost"
                onClick={() => navigator.share({ title: `${name}'s Portal`, url: portalUrl }).catch(() => {})}
              >
                <UpSend size={14} /> Share
              </Button>
            )}
            <a
              href={portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 text-sm font-medium min-h-[44px] px-3 rounded-[11px] text-blue hover:bg-blue-50 transition-colors"
            >
              Open Portal
            </a>
          </div>
        </Card>
      )}

      <Tabs tabs={tabList} active={activeTab} onChange={setActiveTab} />

      <div className="mt-4 space-y-2">
        {/* Jobs tab */}
        {activeTab === 'jobs' && (
          jobsLoading ? <LoadingSpinner /> :
          jobs.length === 0 ? (
            <EmptyState
              icon={Briefcase}
              title="No jobs"
              description="No jobs found for this customer."
              action={canDo('create_jobs') &&
                <Button onClick={() => navigate('/jobs/new', { state: { customer: { id, name } } })} size="sm">
                  Add Job
                </Button>
              }
            />
          ) :
          jobs.map(job => (
            <Card key={job.id || job._id} onClick={() => navigate(`/jobs/${job.id || job._id}`)}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-ink">{job.title || job.job_title}</p>
                  <p className="text-xs text-muted">#{job.job_number || job.id}</p>
                </div>
                <Badge status={job.status} label={job.status?.replace(/_/g, ' ')} />
              </div>
            </Card>
          ))
        )}

        {/* Estimates tab */}
        {activeTab === 'estimates' && (
          estimatesLoading ? <LoadingSpinner /> :
          estimates.length === 0 ? <EmptyState icon={FileText} title="No estimates" /> :
          estimates.map(est => (
            <Card key={est.id || est._id} onClick={() => navigate(`/estimates/${est.id || est._id}`)}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-ink">#{est.estimate_number || est.id}</p>
                  <p className="text-sm text-muted">{est.title || 'Estimate'}</p>
                </div>
                <div className="text-right">
                  {/* David's 63: an option estimate shows each option's own total, on its own line */}
                  {!estimateTotalText(est).includes(' · ') && <p className="font-semibold">{estimateTotalText(est)}</p>}
                  <Badge status={est.status} label={est.status} />
                </div>
              </div>
              {estimateTotalText(est).includes(' · ') && <p className="font-semibold text-sm mt-1.5">{estimateTotalText(est)}</p>}
            </Card>
          ))
        )}

        {/* Invoices tab */}
        {activeTab === 'invoices' && (
          invoicesLoading ? <LoadingSpinner /> :
          invoices.length === 0 ? <EmptyState icon={Receipt} title="No invoices" /> :
          invoices.map(inv => (
            <Card key={inv.id || inv._id} onClick={() => navigate(`/invoices/${inv.id || inv._id}`)}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-ink">#{inv.invoice_number || inv.id}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold">{formatCurrency(inv.total)}</p>
                  <Badge status={inv.status} label={inv.status} />
                </div>
              </div>
            </Card>
          ))
        )}

        {/* Messages tab */}
        {activeTab === 'messages' && (
          <div className="flex flex-col" style={{ minHeight: '400px' }}>
            <div className="flex-1 space-y-3 pb-4">
              {messagesLoading ? (
                <LoadingSpinner />
              ) : messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <UpMessage size={40} className="text-gray-200 mb-3" />
                  <p className="text-muted text-sm">No messages with this customer yet.</p>
                </div>
              ) : (
                messages.map((msg, i) => {
                  const isOutbound = msg.direction === 'outbound' || msg.type === 'outbound';
                  return (
                    <div key={msg.id || i} className={`flex ${isOutbound ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 ${
                        isOutbound ? 'bg-blue text-white rounded-br-sm' : 'bg-background text-ink rounded-bl-sm'
                      }`}>
                        <p className="text-sm">{msg.body || msg.message}</p>
                        <p className={`text-[10px] mt-1 ${isOutbound ? 'text-blue-200' : 'text-muted'}`}>
                          {msg.created_at ? format(new Date(msg.created_at), 'h:mm a') : ''}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>
            {convId ? (
              <form onSubmit={handleSendMessage} className="flex items-center gap-2 pt-3 border-t border-hairline">
                <input
                  type="text"
                  value={messageBody}
                  onChange={e => setMessageBody(e.target.value)}
                  placeholder="Type a message..."
                  className="flex-1 rounded-full border border-hairline px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px]"
                />
                <button
                  type="submit"
                  disabled={sendingMsg || !messageBody.trim()}
                  className="w-11 h-11 bg-[#A9812E] text-pearl hover:bg-[#8A6A3B] rounded-full flex items-center justify-center disabled:opacity-50"
                >
                  <UpSend size={18} />
                </button>
              </form>
            ) : (
              <p className="text-xs text-muted text-center pt-3 border-t border-hairline">
                No SMS conversation found for this customer.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Membership actions (QA#75) */}
      <Modal isOpen={!!memMenu} onClose={() => setMemMenu(null)} title={memMenu?.plan_name || 'Membership'}>
        {memConfirmRemove ? (
          <div className="space-y-3">
            <p className="text-sm text-ink">Remove this membership from the customer? This cannot be undone.</p>
            <div className="flex gap-2 justify-end">
              <Button variant="outlined" onClick={() => setMemConfirmRemove(false)}>Back</Button>
              <Button variant="danger" loading={memBusy} onClick={() => memAction('remove')}>Remove</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {memMenu?.status === 'active' && <Button variant="outlined" disabled={memBusy} onClick={() => memAction('next')}>Schedule Next Job</Button>}
            {memMenu?.status === 'active' && <Button variant="outlined" disabled={memBusy} onClick={() => memAction('paused')}>Pause</Button>}
            {memMenu?.status === 'paused' && <Button variant="outlined" disabled={memBusy} onClick={() => memAction('active')}>Reactivate</Button>}
            {memMenu?.status !== 'cancelled' && <Button variant="outlined" disabled={memBusy} onClick={() => memAction('cancelled')}>Cancel Membership</Button>}
            <Button variant="danger" disabled={memBusy} onClick={() => setMemConfirmRemove(true)}>Remove</Button>
          </div>
        )}
      </Modal>

      {/* Add Membership Modal */}
      <Modal
        isOpen={addMembershipModal}
        onClose={() => setAddMembershipModal(false)}
        title="Add Membership"
        footer={
          <>
            <Button variant="outlined" onClick={() => setAddMembershipModal(false)}>Cancel</Button>
            <Button loading={addingMembership} onClick={handleAddMembership}>Add</Button>
          </>
        }
      >
        <Select
          label="Membership Plan"
          value={membershipPlanId}
          onChange={e => setMembershipPlanId(e.target.value)}
          options={[
            { value: '', label: 'Select a plan...' },
            ...plans.map(p => ({ value: p.id || p._id, label: p.name })),
          ]}
        />
      </Modal>

    </div>
  );
}
