import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import MicButton from '../components/MicButton';   // David's 105
import {
  Edit, Camera, X, ChevronLeft, ChevronRight, Image as ImageIcon,
  Trash2, Navigation, CheckCircle, EyeOff, Receipt,
} from 'lucide-react';
import { UpBack, UpSend, UpPin, UpChevronDown } from '../components/ui/icons';
import { useGet, useMutation } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import api, { formatDate, formatTime, formatPhone, jobsApi, estimateTotalText } from '../lib/api';
import { Card, Badge, Button, Modal, LoadingSpinner, Tabs, Input, Select, Toggle, StepperInput } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';
import { formatInJobZone } from '../lib/timezone';
import { OfferLine, JobEventsCard, DispatchLine } from '../components/JobOffer';
import usePaymentMethods from '../hooks/usePaymentMethods';
import CollectedBy from '../components/CollectedBy';
import PartnerClosingCard from '../components/PartnerClosingCard';
import SourceNoticeCard from '../components/SourceNoticeCard';   // David's 102
import AutoSaveField from '../components/AutoSaveField';
import ManualCloseModal from '../components/ManualCloseModal';
import CloseDateField, { todayLocal } from '../components/CloseDateField';
import ScheduleChangeModal from '../components/ScheduleChangeModal';
import FollowUpLine from '../components/FollowUpLine';   // David 2026-12-24
import QueuedPhotoTile from '../components/QueuedPhotoTile';   // David 2026-12-22
import { addPhoto, subscribe as subscribePhotos } from '../lib/photoQueue';   // David 2026-12-22   // David 2026-12-18 (2)

const JOB_STATUSES = [
  { value: 'unscheduled', label: 'Unscheduled' },
  { value: 'scheduled',   label: 'Scheduled'   },
  { value: 'en_route',    label: 'En Route'     },
  { value: 'in_progress', label: 'In Progress'  },
  { value: 'completed',   label: 'Completed'    },
  { value: 'holding',     label: 'Holding'      },
  { value: 'follow_up',   label: 'Follow-up'    },
  { value: 'cancelled',   label: 'Cancelled'    },
];

const PRIORITY_COLORS = {
  low:    'bg-gray-100 text-muted',
  medium: 'bg-blue-100 text-blue-700',
  high:   'bg-orange-100 text-orange-700',
  urgent: 'bg-red-100 text-red-700',
};

const REMINDER_OPTIONS = [
  { value: '',      label: 'Default' },
  { value: 'email', label: 'Email'   },
  { value: 'sms',   label: 'SMS'     },
  { value: 'both',  label: 'Both'    },
  { value: 'none',  label: 'None'    },
];

const PAYMENT_METHODS = [
  { value: 'cash',        label: 'Cash'        },
  { value: 'check',       label: 'Check'       },
  { value: 'credit_card', label: 'Credit Card' },
  { value: 'ach',         label: 'ACH'         },
];

// Mirror Android TechPermissionsSheet (JobScreens.kt:2826-2833): same keys, same labels.
const TECH_PERM_KEYS = [
  ['collect_payments', 'Collect Payments'],
  ['add_notes',        'Add Notes'],
  ['take_photos',      'Take Photos'],
  ['edit_details',     'Edit Job Details'],
  ['cancel_job',       'Cancel Job'],
  ['view_history',     'View Job History'],
];

const tabList = [
  { id: 'details',  label: 'Details'  },
  { id: 'history',  label: 'History'  },
  { id: 'messages', label: 'Messages' },
];


function formatCurrency(v) {
  return '$' + Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function SectionLabel({ children }) {
  return <p className="text-xs font-semibold text-blue uppercase tracking-wider mb-2 mt-4">{children}</p>;
}

function Lightbox({ photos, startIndex, onClose }) {
  const [idx, setIdx] = useState(startIndex);
  return (
    <div className="fixed inset-0 bg-black/90 z-50 flex flex-col items-center justify-center" onClick={onClose}>
      <button onClick={onClose} className="absolute top-4 right-4 text-white p-2"><X size={28} /></button>
      <div className="flex items-center gap-4 w-full px-4" onClick={e => e.stopPropagation()}>
        <button onClick={() => setIdx(i => Math.max(0, i-1))} className="text-white p-2 disabled:opacity-30" disabled={idx===0}>
          <ChevronLeft size={32} />
        </button>
        <img src={photos[idx]?.url || photos[idx]} alt="" className="flex-1 max-h-[70vh] object-contain rounded-xl" />
        <button onClick={() => setIdx(i => Math.min(photos.length-1, i+1))} className="text-white p-2 disabled:opacity-30" disabled={idx===photos.length-1}>
          <ChevronRight size={32} />
        </button>
      </div>
      <p className="text-white/60 text-sm mt-3">{idx+1} / {photos.length}</p>
    </div>
  );
}


export default function JobDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const { data: job, loading, refetch } = useGet(`/jobs/${id}`);
  const { mutate, loading: mutating } = useMutation();
  const { user, can, canDo } = useAuth();
  const { options: PAY_OPTIONS } = usePaymentMethods();   // David's 91: company list, enabled only

  const [activeTab, setActiveTab]           = useState('details');
  const [statusModal, setStatusModal]       = useState(false);
  const [schedOpen, setSchedOpen]           = useState(false);   // David 2026-12-22: quick schedule change
  const [cancelModal, setCancelModal]       = useState(false);   // David's 102: cancel asks why
  const [cancelReason, setCancelReason]     = useState('');
  const [dispatchModal, setDispatchModal]   = useState(false);
  const [sendToModal, setSendToModal]       = useState(false);
  const [depositModal, setDepositModal]     = useState(false);
  const [depositForm, setDepositForm]       = useState({ method: 'cash', amount: '' });
  const [reminderMethod, setReminderMethod] = useState('');

  // Permissions build: job history log (offers, edits, status, link actions).
  const [events, setEvents] = useState(null)
  async function loadEvents() {
    if (!canDo('job_history')) return
    try { setEvents((await api.get(`/jobs/${id}/events`)).data || []) } catch { setEvents([]) }
  }
  // While a roster tech offer waits for an answer, refresh every 10 s so Accepted / Rejected shows on its own.
  useEffect(() => {
    if (job?.latest_offer?.status !== 'sent' && job?.dispatch?.status !== 'running') return
    const t = setInterval(() => { refetch(); if (activeTab === 'history') loadEvents() }, 10000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.latest_offer?.status, job?.dispatch?.status, activeTab])
  async function offerAction(path, okMsg) {
    try { await api.post(`/jobs/${id}/${path}`); showSnack(okMsg, 'success'); refetch() }
    catch (e) { showSnack(e?.response?.data?.error || 'Could not do that', 'error') }
  }

  // Notes
  const [notes, setNotes]           = useState('');
  const [notesSaving, setNotesSaving] = useState(false);

  // Photos
  const [beforePhotos, setBeforePhotos]     = useState([]);
  const [afterPhotos, setAfterPhotos]       = useState([]);
  // David 2026-12-22: photos kept in this browser until they reach the server (lib/photoQueue.js).
  const [queuedPhotos, setQueuedPhotos] = useState([]);
  const queuedCount = useRef(0);
  useEffect(() => subscribePhotos(all => setQueuedPhotos(all.filter(p => p.scope === 'app' && p.jobId === String(id)))), [id]);
  useEffect(() => {
    if (queuedPhotos.length < queuedCount.current) loadPhotos();   // one landed: show the server copy
    queuedCount.current = queuedPhotos.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queuedPhotos.length]);
  const [lightbox, setLightbox]             = useState(null);
  const [photoToDelete, setPhotoToDelete] = useState(null);   // QA#72

  // Send To
  const [sendToRecipients, setSendToRecipients] = useState([]);
  const [sendToLoading, setSendToLoading]       = useState(false);
  const [selectedRecipient, setSelectedRecipient] = useState(null);
  const [sendMethod, setSendMethod]             = useState('sms');
  const [sendingTo, setSendingTo]               = useState(false);

  // History
  const [jobHistory, setJobHistory]   = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [histNotes, setHistNotes]     = useState([]);   // QA#69
  const [histPhotos, setHistPhotos]   = useState([]);   // QA#69
  const [partnerActing, setPartnerActing]   = useState(false);
  const [histOpen, setHistOpen]   = useState({});
  const [pastJobs, setPastJobs]   = useState([]);
  const [jobEstimates, setJobEstimates] = useState([]);
  const [jobInvoices, setJobInvoices]   = useState([]);
  const [histLoading, setHistLoading]   = useState({});

  // Parts
  const [parts, setParts]           = useState([]);
  const [partsModal, setPartsModal] = useState(false);
  const [partForm, setPartForm]     = useState({ name: '', cost: '', provider: 'company' });
  // David's 102 items 21/22: the server says which "supplied by" choices this person may pick.
  const [partChoices, setPartChoices] = useState(['company', 'tech']);
  const [savingPart, setSavingPart] = useState(false);
  // David 2026-12-18 (2): Close job by hand + the posted split on a closed job.
  const [manualClose, setManualClose] = useState(false);
  const [split, setSplit] = useState(null);
  const [splitKey, setSplitKey] = useState(0);

  // Invoice
  const [jobInvoice, setJobInvoice]         = useState(null);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [addingToInvoice, setAddingToInvoice] = useState(false);

  // Add line item
  const [addItemModal, setAddItemModal] = useState(false);
  const [pbSearch, setPbSearch]         = useState('');
  const [pbResults, setPbResults]       = useState([]);
  const [pbSearching, setPbSearching]   = useState(false);
  const [newItem, setNewItem]           = useState({ name: '', qty: 1, unit_price: '' });
  const [addingItem, setAddingItem]     = useState(false);
  const pbSearchTimeout = useRef(null);

  // Tech permissions
  const [techPerms, setTechPerms]         = useState(null);
  const [techPermSaving, setTechPermSaving] = useState(false);

  // Complete / delete
  const [showComplete, setShowComplete]     = useState(false);
  const [completionNotes, setCompletionNotes] = useState('');
  // David 2026-12-23: the close date. First close: today. Closing again: the original date, kept unless changed.
  const [closeDate, setCloseDate] = useState('');
  const [closeDateEdit, setCloseDateEdit] = useState(null);   // change the date of a closed job
  const [savingCloseDate, setSavingCloseDate] = useState(false);
  const [completing, setCompleting]         = useState(false);
  const [approvingEarnings, setApprovingEarnings] = useState(false);
  // Partner-split form (mirrors Android CompleteJobScreen). Only used when job.agreement_id != null.
  const [partsPaidBy, setPartsPaidBy]             = useState('none');   // sender|receiver|none
  const [partsAmount, setPartsAmount]             = useState('');
  // David's 102 item 23: partner jobs take parts from the job's parts list, per company that bought them.
  const [partnerParts, setPartnerParts]           = useState(null);
  const [paymentCollectedBy, setPaymentCollectedBy] = useState('sender'); // sender|receiver
  const [hasCcFee, setHasCcFee]                   = useState(false);
  const [ccFeeAmount, setCcFeeAmount]             = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [arriving, setArriving]             = useState(false);
  const [showArrivedConfirm, setShowArrivedConfirm] = useState(false); // QA#103

  // Profit allocation override
  const [showProfitModal, setShowProfitModal]               = useState(false);
  const [profitOverrideEnabled, setProfitOverrideEnabled]   = useState(false);
  const [profitSourcePct, setProfitSourcePct]               = useState('');
  const [profitTechPct, setProfitTechPct]                   = useState('');
  // David's 102 item 24: $ or % per side, and per-job parts / card fee / other fee overrides.
  const [ovr, setOvr] = useState({ techMode: 'pct', srcMode: 'pct', parts: '', fees: '', custom: '', customLabel: '' });
  const [ovrPreview, setOvrPreview] = useState(null);
  const [profitSubmitting, setProfitSubmitting]             = useState(false);

  // Messages
  const [jobMessages, setJobMessages]   = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [convId, setConvId]             = useState(null);
  const [messageBody, setMessageBody]   = useState('');
  const [sendingMsg, setSendingMsg]     = useState(false);
  const messagesEndRef = useRef(null);

  const jobData = job?.job || job;

  // ── sync notes ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!jobData) return;
    if (jobData.notes != null) setNotes(jobData.notes || '');
  }, [jobData?.id]);

  // ── load before/after photos via /uploads (mirror Android getUploads) ───────
  useEffect(() => { if (id) loadPhotos(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  // David's 102 item 23: the partner closing reads the job's parts list per side (server numbers).
  useEffect(() => { if (id && showComplete) jobsApi.partnerParts(id).then(r => setPartnerParts(r.data)).catch(() => setPartnerParts(null)); }, [id, showComplete]);
  useEffect(() => { if (showComplete) setCloseDate(jobData?.closed_on || todayLocal()); }, [showComplete]); // eslint-disable-line react-hooks/exhaustive-deps

  // QA#73: partner completion banner + Confirm (Android parity: GET /jobs/:id/completion).
  const [completion, setCompletion] = useState(null);
  const [showCompletion, setShowCompletion] = useState(false);
  const [confirmingCompletion, setConfirmingCompletion] = useState(false);
  const jobStatusForCompletion = (job?.job || job)?.status;
  useEffect(() => {
    if (!id || jobStatusForCompletion !== 'completed') { setCompletion(null); return; }
    api.get(`/jobs/${id}/completion`).then(r => setCompletion(r.data?.id ? r.data : null)).catch(() => setCompletion(null));
  }, [id, jobStatusForCompletion]);
  async function handleConfirmCompletion() {
    setConfirmingCompletion(true);
    try {
      await api.post(`/jobs/${id}/completion/confirm`);
      const r = await api.get(`/jobs/${id}/completion`);
      setCompletion(r.data?.id ? r.data : null);
      setShowCompletion(false);
      showSnack('Completion confirmed', 'success');
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to confirm', 'error');
    } finally { setConfirmingCompletion(false); }
  }

  useEffect(() => {
    if (jobData?.reminder_method != null) setReminderMethod(jobData.reminder_method || '');
  }, [jobData?.reminder_method]);

  useEffect(() => {
    if (!jobData) return;
    // Normalize to Android's 6 keys + editor semantics (JobScreens.kt:2835):
    // view_history default-allow (!== false); all others default-deny (=== true).
    const tp = jobData.tech_permissions || {};
    setTechPerms({
      collect_payments: tp.collect_payments === true,
      add_notes:        tp.add_notes === true,
      take_photos:      tp.take_photos === true,
      edit_details:     tp.edit_details === true,
      cancel_job:       tp.cancel_job === true,
      view_history:     tp.view_history !== false,
    });
  }, [jobData?.id]);

  // ── load job parts ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!id) return;
    jobsApi.getParts(id).then(r => setParts(r.data || [])).catch(() => {});
  }, [id]);

  // ── closed job: the posted profit allocation (GET /jobs/:id/split; 403 = hide) ──
  const jobStatusForSplit = (job?.job || job)?.status;
  useEffect(() => {
    if (!id || jobStatusForSplit !== 'completed' || !can('accounting_earnings', 'view')) { setSplit(null); return; }
    api.get(`/jobs/${id}/split`).then(r => setSplit(r.data?.posted ? r.data : null)).catch(() => setSplit(null));
  }, [id, jobStatusForSplit, splitKey]); // eslint-disable-line react-hooks/exhaustive-deps

  async function afterManualClose(msg) {
    setManualClose(false);
    showSnack(msg || 'Job closed', 'success');
    refetch();
    await loadInvoice();
    jobsApi.getParts(id).then(r => setParts(r.data || [])).catch(() => {});
    setSplitKey(k => k + 1);
  }

  // ── load job invoice ───────────────────────────────────────────────────────
  async function loadInvoice() {
    if (!id) return;
    setInvoiceLoading(true);
    try {
      const r = await api.get(`/invoices?job_id=${id}&limit=1`);
      const invList = r.data?.invoices || r.data || [];
      setJobInvoice(invList[0] || null);
    } catch { /* ignore transient */ }
    finally { setInvoiceLoading(false); }
  }
  useEffect(() => { loadInvoice(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── load estimates for this job (matches Android JobDetail flow) ──────────
  // Backend GET /api/jobs/:id does not return estimates; fetch separately.
  const [currentJobEstimates, setCurrentJobEstimates] = useState([]);
  useEffect(() => {
    if (!id) return;
    api.get(`/estimates?job_id=${id}`)
      .then(r => {
        const list = r.data?.estimates || r.data || [];
        setCurrentJobEstimates(Array.isArray(list) ? list : []);
      })
      .catch(() => setCurrentJobEstimates([]));
  }, [id]);

  // ── messages ───────────────────────────────────────────────────────────────
  useEffect(() => {
    if (activeTab !== 'messages' || !id) return;
    setMessagesLoading(true);
    api.get(`/sms/job/${id}/messages`)
      .then(res => {
        const msgs = res.data?.messages || (Array.isArray(res.data) ? res.data : []);
        setJobMessages(msgs);
        // Mirror Android: derive convId from the first message object (the bare-array
        // response carries no top-level conversation_id). Empty thread → null → composer hidden.
        setConvId(msgs[0]?.conversation_id ?? null);
      })
      .catch(() => setJobMessages([]))
      .finally(() => setMessagesLoading(false));
  }, [activeTab, id]);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [jobMessages.length]);

  // ── send-to recipients (P2.36: ALL assignable — self, team, roster, partners) ──
  useEffect(() => {
    if (!sendToModal || !jobData) return;
    setSendToLoading(true);
    const recipients = [];
    // Self first — an owner/dispatcher can send the job to their own phone/email.
    if (user?.id) recipients.push({
      id: user.id, name: `${`${user.first_name || ''} ${user.last_name || ''}`.trim() || 'You'} (You)`,
      type: 'app_user', phone: user.phone || null, email: user.email || null,
    });
    Promise.allSettled([
      api.get('/users'),
      api.get('/roster-techs'),
      api.get('/network/connections/active-simple'),
    ]).then(([usersR, rosterR, partnersR]) => {
      const users = usersR.status === 'fulfilled' ? (usersR.value.data?.users || usersR.value.data || []) : [];
      users.filter(u => u.id !== user?.id).forEach(u => recipients.push({
        id: u.id, name: `${u.first_name || ''} ${u.last_name || ''}`.trim() || 'Team member',
        type: 'app_user', phone: u.phone || null, email: u.email || null,
      }));
      const roster = rosterR.status === 'fulfilled' ? (rosterR.value.data?.roster_techs || rosterR.value.data || []) : [];
      roster.forEach(t => recipients.push({ id: t.id, name: t.name, type: 'roster_tech', phone: t.phone || null, email: t.email || null }));
      const partners = partnersR.status === 'fulfilled' ? (partnersR.value.data || []) : [];
      partners.forEach(c => recipients.push({ id: c.partner_id, name: c.partner_name, type: 'partner', connection_id: c.connection_id }));
      setSendToRecipients(recipients);
    }).catch(() => setSendToRecipients(recipients))
      .finally(() => setSendToLoading(false));
  }, [sendToModal]);

  // ── handlers ───────────────────────────────────────────────────────────────
  async function handlePartnerStatus(action) {
    setPartnerActing(true);
    try {
      await api.post(`/jobs/${id}/confirm-partner-status`, { action });
      showSnack('Status updated', 'success');
      refetch();
    } catch { showSnack('Failed to update status', 'error'); }
    finally { setPartnerActing(false); }
  }

  function handlePbSearch(val) {
    setPbSearch(val);
    clearTimeout(pbSearchTimeout.current);
    if (!val.trim()) { setPbResults([]); return; }
    setPbSearching(true);
    pbSearchTimeout.current = setTimeout(async () => {
      try {
        const res = await api.get(`/pricebook/items?search=${encodeURIComponent(val)}&limit=10`);
        setPbResults(res.data?.items || res.data || []);
      } catch { setPbResults([]); }
      finally { setPbSearching(false); }
    }, 300);
  }

  function selectPbItem(item) {
    setNewItem({ name: item.name, qty: 1, unit_price: item.unit_price || item.price || '' });
    setPbSearch(item.name);
    setPbResults([]);
  }

  async function handleAddLineItem() {
    if (!newItem.name.trim()) { showSnack('Item name required', 'error'); return; }
    if (!jobInvoice?.id) { showSnack('No invoice exists for this job. Create one first.', 'error'); return; }
    setAddingItem(true);
    try {
      const current = jobInvoice.line_items || [];
      const updated = [...current, {
        name: newItem.name,
        quantity: newItem.qty,
        unit_price: Number(newItem.unit_price) || 0,
        total: (Number(newItem.unit_price) || 0) * newItem.qty,
        item_type: 'service',
      }];
      await api.put(`/invoices/${jobInvoice.id}`, { line_items: updated });
      showSnack('Item added', 'success');
      setAddItemModal(false);
      setNewItem({ name: '', qty: 1, unit_price: '' });
      setPbSearch(''); setPbResults([]);
      refetch();
    } catch { showSnack('Failed to add item', 'error'); }
    finally { setAddingItem(false); }
  }

  async function handleTechPermToggle(key, value) {
    const updated = { ...(techPerms || {}), [key]: value };
    setTechPerms(updated);
    setTechPermSaving(true);
    try {
      await jobsApi.update(id, { tech_permissions: updated });
      showSnack('Saved', 'success');
      refetch();  // so canViewHistory + other gates reflect the change
    } catch {
      setTechPerms(prev => ({ ...prev, [key]: !value }));
      showSnack('Failed to save', 'error');
    } finally { setTechPermSaving(false); }
  }

  async function toggleHistSection(section) {
    const isOpening = !histOpen[section];
    setHistOpen(prev => ({ ...prev, [section]: isOpening }));
    if (!isOpening || histLoading[section]) return;
    setHistLoading(prev => ({ ...prev, [section]: true }));
    try {
      if (['past_jobs','estimates','invoices'].includes(section) && jobData?.customer_id) {
        const res = await api.get(`/customers/${jobData.customer_id}/history`, { params: { exclude_job_id: id } });
        const hist = res.data || {};
        setPastJobs(hist.jobs || []);
        setJobEstimates(hist.estimates || []);
        setJobInvoices(hist.invoices || []);
      }
      // QA#69: Notes / Photos come from the customer's OTHER jobs (same call), like Android.
      if (['notes','photos'].includes(section) && jobData?.customer_id) {
        const res = await api.get(`/customers/${jobData.customer_id}/history`, { params: { exclude_job_id: id } });
        setHistNotes(res.data?.notes || []);
        setHistPhotos(res.data?.photos || []);
      }
    } catch {}
    finally { setHistLoading(prev => ({ ...prev, [section]: false })); }
  }


  async function handleCompleteJob() {
    setCompleting(true);
    try {
      // Mirror Android: partner jobs send the split form, non-partner jobs send notes only.
      // payment_method dropped (it was never read by the backend).
      const isPartner = jobData?.agreement_id != null;
      const body = isPartner
        ? {
            parts_paid_by: partsPaidBy,
            parts_amount: partsPaidBy === 'none' ? 0 : (Number(partsAmount) || 0),
            payment_collected_by: paymentCollectedBy,
            cc_fee_amount: hasCcFee ? (Number(ccFeeAmount) || 0) : 0,
            cc_fee_paid_by: paymentCollectedBy,   // the card fee goes back to the side that charged
            ...(completionNotes ? { notes: completionNotes } : {}),
          }
        : (completionNotes ? { notes: completionNotes } : {});
      if (closeDate) body.close_date = closeDate;
      const res = await jobsApi.complete(id, body);
      setShowComplete(false);
      showSnack(res?.data?.message || res?.message || 'Job completed', 'success');
      refetch();
    } catch (err) { showSnack(err.response?.data?.error || 'Failed to complete job', 'error'); }
    finally { setCompleting(false); }
  }

  async function handleApproveEarnings() {
    setApprovingEarnings(true);
    try {
      await jobsApi.approveEarnings(id);
      showSnack('Earnings approved', 'success');
      refetch();
    } catch (err) { showSnack(err.response?.data?.error || 'Failed to approve earnings', 'error'); }
    finally { setApprovingEarnings(false); }
  }

  async function handleRestoreJob() {
    try {
      await jobsApi.restore(id);
      showSnack('Job restored!', 'success');
      refetch();
    } catch (err) { showSnack(err.response?.data?.error || 'Failed to restore job', 'error'); }
  }

  async function handleDeleteJob() {
    try {
      await jobsApi.delete(id);
      showSnack('Job archived', 'success');
      navigate('/jobs');
    } catch (err) { showSnack(err.response?.data?.error || 'Failed to delete job', 'error'); }
    setShowDeleteConfirm(false);
  }

  async function handleStatusChange(status) {
    // Mirror Android: "Completed" routes through the Complete flow (/complete), never /status.
    // This applies the >100% guard + partner split + job_completion_details that /status skips.
    if (status === 'completed') {
      setStatusModal(false);
      setShowComplete(true);
      return;
    }
    if (status === 'cancelled') { setStatusModal(false); handleCancelJob(); return; }
    try {
      await mutate('post', `/jobs/${id}/status`, { status });
      setStatusModal(false);
      refetch();
      showSnack('Status updated', 'success');
    } catch (err) { showSnack(err?.response?.data?.error || 'Failed to update status', 'error'); }
  }

  function handleCreateEstimate() {
    const params = new URLSearchParams();
    params.set('job_id', id);
    if (jobData?.customer_id) params.set('customer_id', jobData.customer_id);
    navigate(`/estimates/new?${params.toString()}`);
  }

  async function handleDispatch() {
    // Send the dispatcher's REAL location for a real ETA when available; if
    // geolocation is denied/unavailable (e.g. an office desktop), omit it — the
    // backend skips the ETA gracefully. Don't send fake 0,0 (it's the ocean).
    const getCoords = () => new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ tech_lat: pos.coords.latitude, tech_lng: pos.coords.longitude }),
        () => resolve(null),
        { timeout: 5000, maximumAge: 60000 }
      );
    });
    try {
      const coords = await getCoords();
      const res = await mutate('post', `/jobs/${id}/dispatch`, coords || {});
      setDispatchModal(false);
      refetch();
      const eta = res?.eta || res?.data?.eta;
      // QA#143: say so when the customer text did not go out (the job is still dispatched).
      if (res?.sms_sent === false) showSnack(`Tech dispatched. Customer was not texted: ${res?.sms_error || 'the text could not be sent.'}`, 'error');
      else showSnack(eta ? `Customer notified. ETA: ${eta}` : 'Tech dispatched', 'success');
    } catch { showSnack('Failed to dispatch', 'error'); }
  }

  async function handleArrived() {
    setArriving(true);
    try {
      const r = await jobsApi.arrived(id);
      // QA#143: say so when the customer text did not go out.
      if (r?.data?.sms_sent === false) showSnack(`Arrived. Customer was not texted: ${r?.data?.sms_error || 'the text could not be sent.'}`, 'error');
      else showSnack('Arrival notified', 'success');
      refetch();
    } catch (err) { showSnack(err?.response?.data?.error || 'Failed to notify arrival', 'error'); }
    finally { setArriving(false); }
  }

  async function handleSendTo() {
    if (!selectedRecipient) return;
    setSendingTo(true);
    try {
      if (selectedRecipient.type === 'partner') {
        await api.post(`/jobs/${id}/send-to-partner`, {
          partner_company_id: selectedRecipient.id,
          connection_id: selectedRecipient.connection_id,
          notes: '',
          tech_permissions: {
            add_notes: true, collect_payments: true, take_photos: true,
            add_parts: false, edit_details: false, cancel_job: false, view_history: true,
          },
        });
        showSnack(`Job sent to ${selectedRecipient.name}`, 'success');
        refetch();
      } else {
        await api.post('/roster-techs/notify-tech', { job_id: id, tech_id: selectedRecipient.id, tech_type: selectedRecipient.type, method: sendMethod });
        showSnack(`Sent to ${selectedRecipient.name}`, 'success');
      }
      setSendToModal(false);
      setSelectedRecipient(null);
    } catch { showSnack('Failed to send', 'error'); }
    finally { setSendingTo(false); }
  }

  // Charge payment against the job's invoice (POST /invoices/:id/payment). Distinct from the
  // estimate collect-deposit feature — this records a real payment, updates balance/status, ledger.
  async function handleChargePayment() {
    if (!jobInvoice?.id) { showSnack('No invoice to charge — use Add to Invoice first.', 'error'); return; }
    try {
      await mutate('post', `/invoices/${jobInvoice.id}/payment`, {
        method: depositForm.method,
        amount: Number(depositForm.amount),
        ...(depositForm.collected_by ? { collected_by: depositForm.collected_by } : {}),
      });
      setDepositModal(false);
      refetch();
      await loadInvoice();  // reflect new balance/status
      showSnack('Payment recorded', 'success');
    } catch { showSnack('Failed to record payment', 'error'); }
  }

  async function handleReminderChange(e) {
    const method = e.target.value, before = reminderMethod;
    setReminderMethod(method);
    try { await api.patch(`/jobs/${id}/reminder-method`, { reminder_method: method || 'default' }); }
    catch { setReminderMethod(before); showSnack('Failed to change notifications', 'error'); }
  }

  async function handleNotesBlur() {
    if (!jobData || notes === (jobData.notes || '')) return;
    setNotesSaving(true);
    try {
      await jobsApi.update(id, { notes });
      showSnack('Notes saved', 'success');
    } catch { showSnack('Failed to save notes', 'error'); }
    finally { setNotesSaving(false); }
  }

  // Load before/after photos from /uploads (mirror Android getUploads: query params + purpose).
  async function loadPhotos() {
    try {
      const [b, a] = await Promise.all([
        api.get('/uploads', { params: { entity_type: 'job', entity_id: id, purpose: 'before_photo' } }),
        api.get('/uploads', { params: { entity_type: 'job', entity_id: id, purpose: 'after_photo' } }),
      ]);
      setBeforePhotos(b.data || []);
      setAfterPhotos(a.data || []);
    } catch { /* keep prior on transient error */ }
  }

  // David 2026-12-22: the photo is kept and uploads in the background; the tech can take the next one at once.
  async function handlePhotoUpload(e, type) {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    for (const file of files) {
      try { await addPhoto({ scope: 'app', jobId: id, purpose: `${type}_photo`, file }); }
      catch { showSnack('Could not keep the photo in this browser', 'error'); }
    }
  }

  // QA#72: delete a Before/After photo after a confirm (DELETE /uploads/:id, same route Android uses).
  // David's 111: the customer portal shows every job photo; the office can hide any one.
  async function togglePortalPhoto(photo) {
    const url = photo?.url || photo;
    if (!url) return;
    const hidden = (jobData?.portal_hidden_photos || []).includes(url);
    try {
      await api.post(`/jobs/${id}/photos/portal`, { photo_url: url, hidden: !hidden });
      showSnack(hidden ? 'Photo shows on the customer portal' : 'Photo hidden from the customer portal', 'success');
      refetch();
    } catch (err) { showSnack(err?.response?.data?.error || 'Could not change the photo', 'error'); }
  }

  async function confirmDeletePhoto() {
    const p = photoToDelete;
    setPhotoToDelete(null);
    const key = p?.filename || p?.id;   // the route matches the file name (as Android sends) or a numeric id
    if (!key) return;
    try { await api.delete(`/uploads/${encodeURIComponent(key)}`); await loadPhotos(); showSnack('Photo deleted', 'success'); }
    catch (err) { showSnack(err?.response?.data?.error || 'Failed to delete photo', 'error'); }
  }

  async function handleSendMessage(e) {
    e.preventDefault();
    if (!messageBody.trim() || !convId) return;
    setSendingMsg(true);
    try {
      // QA#143: the text belongs to this job, even if the thread is shared with older jobs.
      await api.post(`/sms/conversations/${convId}/send`, { message: messageBody, job_id: id });
      setMessageBody('');
      const res = await api.get(`/sms/job/${id}/messages`);
      setJobMessages(res.data?.messages || (Array.isArray(res.data) ? res.data : []));
    } catch (err) { showSnack(err?.response?.data?.error || 'Failed to send message', 'error'); }
    finally { setSendingMsg(false); }
  }

  // Parts handlers
  async function handleSavePart() {
    if (!partForm.name.trim()) { showSnack('Part name required', 'error'); return; }
    setSavingPart(true);
    try {
      const r = await jobsApi.savePart(id, { name: partForm.name.trim(), cost: Number(partForm.cost)||0, provider: partForm.provider });
      setParts(prev => [...prev, r.data]);
      setPartsModal(false);
      setPartForm({ name: '', cost: '', provider: partChoices[0] || 'company' });
      showSnack('Part added', 'success');
    } catch (e) { showSnack(e?.response?.data?.error || 'Failed to add part', 'error'); }
    finally { setSavingPart(false); }
  }

  async function handleDeletePart(partId) {
    try {
      await jobsApi.deletePart(id, partId);
      setParts(prev => prev.filter(p => p.id !== partId));
      showSnack('Part removed', 'success');
    } catch { showSnack('Failed to remove part', 'error'); }
  }

  // Add to invoice — auto-create blank draft if none exists
  async function handleAddToInvoice() {
    setAddingToInvoice(true);
    try {
      if (!jobInvoice) {
        const r = await api.post('/invoices', {
          customer_id: jobData.customer_id,
          job_id: id,
          line_items: [],
        });
        const inv = r.data?.invoice || r.data;
        setJobInvoice(inv);
        navigate(`/invoices/${inv.id}`);
      } else {
        navigate(`/invoices/${jobInvoice.id}`);
      }
    } catch { showSnack('Failed to create invoice', 'error'); }
    finally { setAddingToInvoice(false); }
  }

  function handleSendReceipt() {
    if (!jobInvoice?.id) { showSnack('No invoice found. Create an invoice first.', 'error'); return; }
    navigate(`/invoices/${jobInvoice.id}`, { state: { openReceipt: true } });
  }

  // David's 102: cancel asks for the reason first; it is saved on the job and goes to the source.
  function handleCancelJob() { setCancelReason(''); setCancelModal(true); }
  async function confirmCancelJob() {
    try {
      await mutate('post', `/jobs/${id}/status`, { status: 'cancelled', reason: cancelReason.trim() });
      setCancelModal(false);
      showSnack('Job cancelled', 'success');
      refetch();
    } catch { showSnack('Failed to cancel job', 'error'); }
  }

  function handleNavigate() {
    const addr = jobData?.address || jobData?.service_address || '';
    if (!addr) return;
    window.open('https://maps.google.com/?q=' + encodeURIComponent(addr), '_blank');
  }

  // Only the first load shows the full-page spinner; a reload after an in-place save (David's 81) keeps the screen.
  if (loading && !job) return <LoadingSpinner fullPage />;
  if (!jobData) return <div className="p-4 text-muted">Job not found.</div>;

  function openProfitModal() {
    const j = jobData || {};
    setProfitOverrideEnabled(j.profit_override === true);
    const techAmt = j.override_tech_amount != null, srcAmt = j.override_source_amount != null;
    setProfitSourcePct(srcAmt ? String(Number(j.override_source_amount)) : (j.override_source_pct != null ? String(j.override_source_pct) : ''));
    setProfitTechPct(techAmt ? String(Number(j.override_tech_amount)) : (j.override_tech_pct != null ? String(j.override_tech_pct) : ''));
    const str = (v) => v != null ? String(Number(v)) : '';
    setOvr({ techMode: techAmt ? 'amt' : 'pct', srcMode: srcAmt ? 'amt' : 'pct',
      parts: str(j.override_parts), fees: str(j.override_fees), custom: str(j.override_custom_fee), customLabel: j.override_custom_fee_label || '' });
    setOvrPreview(null);
    setShowProfitModal(true);
  }

  // The body for both the save and the server preview (same math, utils/split.js).
  function overrideBody() {
    const n = (v) => (v === '' || v == null || isNaN(parseFloat(v))) ? null : parseFloat(v);
    return {
      override_tech_pct: ovr.techMode === 'pct' ? n(profitTechPct) : null,
      override_tech_amount: ovr.techMode === 'amt' ? n(profitTechPct) : null,
      override_source_pct: ovr.srcMode === 'pct' ? n(profitSourcePct) : null,
      override_source_amount: ovr.srcMode === 'amt' ? n(profitSourcePct) : null,
      override_parts: n(ovr.parts), override_fees: n(ovr.fees), override_custom_fee: n(ovr.custom),
      override_custom_fee_label: ovr.customLabel.trim() || null,
    };
  }

  async function handleSaveProfitOverride() {
    setProfitSubmitting(true);
    try {
      const body = { profit_override: profitOverrideEnabled };
      if (profitOverrideEnabled) {
        const o = overrideBody();
        if (Object.entries(o).every(([k, v]) => k === 'override_custom_fee_label' || v == null)) {
          showSnack('Enter at least one number, or turn the override off', 'error');
          setProfitSubmitting(false);
          return;
        }
        Object.assign(body, o);
      }
      await jobsApi.update(id, body);
      showSnack('Profit allocation saved', 'success');
      setShowProfitModal(false);
      refetch();
      setSplitKey(k => k + 1);
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to save profit allocation', 'error');
    } finally {
      setProfitSubmitting(false);
    }
  }

  const overrideSum = (ovr.srcMode === 'pct' ? (parseFloat(profitSourcePct) || 0) : 0) + (ovr.techMode === 'pct' ? (parseFloat(profitTechPct) || 0) : 0);
  const isOverrideConflict = profitOverrideEnabled && ovr.srcMode === 'pct' && ovr.techMode === 'pct' && overrideSum > 100;

  const isDeletedOrCancelled = ['deleted','cancelled'].includes(jobData.status);
  // David 2026-12-18 (2): Close job by hand (POST /jobs/:id/manual-close) needs full Jobs, full
  // Payments and the Mark completed switch; open, non-partner jobs only (the server refuses the rest).
  const isOpenJob = !isDeletedOrCancelled && jobData.status !== 'completed';
  const canManualClose = isOpenJob && !jobData.sent_to_company_id
    && can('jobs', 'full') && can('payments_refunds', 'full') && canDo('mark_completed');
  const hasUnpaidInvoice = !!jobInvoice && jobInvoice.status !== 'paid';
  // QA#40: partner roles (see the banner comment below).
  const myCompanyId = user?.company_id;
  const isPartnerReceiver = !!jobData.sent_to_company_id && jobData.sent_to_company_id === myCompanyId;
  const isPartnerSender = !!jobData.sent_to_company_id && !!myCompanyId && jobData.sent_to_company_id !== myCompanyId;
  const hasDeposit   = jobData.deposit_required && !jobData.deposit_collected;
  const address      = jobData.address || jobData.service_address || '';
  const lineItems    = jobData.line_items || jobData.charges || [];
  const lineItemsTotal = lineItems.reduce((s, item) => s + Number(item.total || item.amount || 0), 0);
  const priorityLabel = jobData.priority ? (jobData.priority.charAt(0).toUpperCase() + jobData.priority.slice(1)) : null;
  const priorityStyle = PRIORITY_COLORS[jobData.priority] || 'bg-gray-100 text-muted';

  // ── History gate (permissions build; mirrors Android JobScreens.kt) ──
  // Decided by the person's switches, not the role name: 'See customer history' and 'See job history'.
  // A tech with own-jobs access also honours the per-job view_history switch.
  const isTech = !can('jobs', 'full');
  const jobHistOk = !isTech || jobData.tech_permissions?.view_history !== false;
  const canCustHistory = canDo('customer_history') && jobHistOk;
  const canJobHistory = canDo('job_history') && jobHistOk;
  const canViewHistory = canCustHistory || canJobHistory;
  const visibleTabs = canViewHistory ? tabList : tabList.filter(t => t.id !== 'history');

  // ── Earnings-approval capability (mirrors backend canApproveEarnings) ──
  // Frames an "approve earnings" capability that maps to owner/admin today; this is
  // the web-side seam for the future per-actor permission. Non-approvers still see the
  // pending badge (informational) but get no button.
  const earningsPendingReview = jobData.review_status === 'pending_review';
  const canApproveEarnings = can('accounting_earnings', 'full') && canDo('approve_payout');

  // ── Complete-Job partner split + live calc (mirrors Android CompleteJobScreen 2999-3010) ──
  const isPartnerJob   = jobData.agreement_id != null;
  const calcGross      = Number(jobInvoice?.total || 0);
  // Same math as the server (utils/split.js partnerSplit), David's split rule 2026-12-16: the card fee
  // comes off first, then the parts, the rest splits by the %; parts go back to the side that bought
  // them and the card fee goes back to the side that collected (made the charge).
  const listParts      = !!partnerParts?.has_parts;
  const typedParts     = partsPaidBy === 'none' ? 0 : (Number(partsAmount) || 0);
  const calcPartsS     = listParts ? Number(partnerParts.parts_sender || 0) : (partsPaidBy === 'sender' ? typedParts : 0);
  const calcPartsR     = listParts ? Number(partnerParts.parts_receiver || 0) : (partsPaidBy === 'receiver' ? typedParts : 0);
  const calcParts      = listParts ? calcPartsS + calcPartsR : typedParts;
  const calcCc         = hasCcFee ? (Number(ccFeeAmount) || 0) : 0;
  const calcNet        = calcGross - calcParts - calcCc;
  const senderPct      = Number(jobData.sender_keeps_pct || 0);
  const receiverPct    = Number(jobData.receiver_keeps_pct || 0);
  const calcBase       = calcGross - calcCc - calcParts;
  const calcFeeS       = paymentCollectedBy === 'sender' ? calcCc : 0;
  const calcFeeR       = calcCc - calcFeeS;
  const calcSender     = calcBase * (senderPct / 100) + calcPartsS + calcFeeS;
  const calcReceiver   = calcBase * (receiverPct / 100) + calcPartsR + calcFeeR;

  return (
    <div className="p-4 max-w-3xl mx-auto pb-8">

      {/* ── Section 1: Top Bar ─────────────────────────────────────────────── */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-3 flex-wrap flex-1 min-w-0">
          <button onClick={() => navigate(-1)}
            className="p-2 -ml-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
            <UpBack size={20} />
          </button>
          <h1 className="text-xl font-bold text-ink">
            #{jobData.job_number || jobData.id?.slice(0,8)}
          </h1>
          {/* Status badge */}
          <button onClick={() => setStatusModal(true)} className="min-h-[36px] flex items-center">
            <Badge status={jobData.status} label={(jobData.status||'').replace(/_/g,' ')} className="uppercase" />
          </button>
          {/* Priority chip */}
          {priorityLabel && jobData.priority !== 'none' && (
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${priorityStyle}`}>
              {priorityLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Dispatch icon — only when unscheduled or scheduled */}
          {['unscheduled', 'scheduled'].includes(jobData.status) && (
            <button onClick={() => setDispatchModal(true)} title="Dispatch"
              className="p-2 rounded-xl hover:bg-blue-50 min-h-[44px] min-w-[44px] flex items-center justify-center text-blue">
              <Navigation size={18} />
            </button>
          )}
          {/* Arrived icon — when en_route */}
          {jobData.status === 'en_route' && (
            <button onClick={() => setShowArrivedConfirm(true)} disabled={arriving} title="Mark Arrived"
              className="p-2 rounded-xl hover:bg-green-50 min-h-[44px] min-w-[44px] flex items-center justify-center text-green-600 disabled:opacity-50">
              <CheckCircle size={18} />
            </button>
          )}
          {/* Edit */}
          <button onClick={() => navigate(`/jobs/${id}/edit`)}
            className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
            <Edit size={20} />
          </button>
          {/* Delete */}
          {jobData.status !== 'deleted' && can('jobs','full') && (
            <button onClick={() => setShowDeleteConfirm(true)}
              className="p-2 rounded-xl hover:bg-red-50 min-h-[44px] min-w-[44px] flex items-center justify-center text-red-500">
              <Trash2 size={18} />
            </button>
          )}
        </div>
      </div>

      {/* Earnings pending-review banner (gate). Approvers (owner/admin) get the
          release button; everyone else sees it as informational. */}
      {earningsPendingReview && (
        <div className="mb-3 bg-orange-50 border border-orange-200 rounded-xl px-4 py-3 flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-orange-800">Earnings pending review</p>
            <p className="text-xs text-orange-700 mt-0.5">
              This job was completed by a team member. Earnings are held until an owner or admin approves them.
            </p>
          </div>
          {canApproveEarnings && (
            <Button onClick={handleApproveEarnings} disabled={approvingEarnings} className="shrink-0">
              {approvingEarnings ? 'Approving…' : 'Approve Earnings'}
            </Button>
          )}
        </div>
      )}

      {/* David 2026-12-23: the close date (reports and pay count the job on it). */}
      {jobData.closed_on && ['completed', 'holding'].includes(jobData.status) && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-hairline bg-card px-4 py-2" data-testid="closed-on">
          <p className="text-sm text-ink">Closed on <span className="font-semibold">{new Date(jobData.closed_on + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span></p>
          {canDo('reopen_jobs') && !isPartnerReceiver && (
            <Button variant="outlined" className="!px-3" onClick={() => setCloseDateEdit(jobData.closed_on)}>Change</Button>
          )}
        </div>
      )}

      {/* Partner banners.
          QA#40: the server sets sent_by_company_id to the SENDER itself, so both banners
          showed for the sender and the receiver got Confirm/Dispute buttons that 404 (only the
          sender may confirm). Same test as Android: receiver = sent_to is my company; sender =
          the job went to a partner that isn't me. */}
      {isPartnerSender && (
        <div className="mb-3 bg-blue-50 border border-blue-200 rounded-xl px-4 py-3">
          <p className="text-sm font-semibold text-blue-800">Sent to: {jobData.sent_to_company_name || 'Partner Company'}</p>
          <p className="text-xs text-blue-600">This job was forwarded to a network partner</p>
          {/* David's 87: both sides approve a partner closing and any change (replaces Confirm / Dispute). */}
          <PartnerClosingCard jobId={id} canAct={can('jobs', 'full')} onChanged={refetch} />
        </div>
      )}
      {isPartnerReceiver && (
        <div className="mb-3 bg-green-50 border border-green-200 rounded-xl px-4 py-3">
          <p className="text-sm font-semibold text-green-800">Received from: {jobData.sent_by_company_name || 'Partner Company'}</p>
          <p className="text-xs text-green-600">This job was sent by a network partner</p>
          <PartnerClosingCard jobId={id} canAct={can('jobs', 'full')} onChanged={refetch} />
        </div>
      )}
      {jobData.membership_id && (
        <div className="mb-3 bg-amber-50 border border-amber-300 rounded-xl px-4 py-3">
          <p className="text-sm font-semibold text-amber-800">Membership: {jobData.membership_name || 'Active Member'}</p>
          <p className="text-xs text-amber-600">Customer has an active membership plan</p>
        </div>
      )}

      {/* ── Section 2: Tabs ────────────────────────────────────────────────── */}
      <Tabs tabs={visibleTabs} active={activeTab} onChange={setActiveTab} />

      <div className="mt-4 space-y-4">

        {/* ─── DETAILS TAB ──────────────────────────────────────────────────── */}
        {activeTab === 'details' && (
          <>
            {/* QA#73: completion banner (Android parity) */}
            {/* No "Completion pending review" card (David 2026-12-14): a closed job is closed; reopen to edit the closing. */}

            {/* Section 3: Compact reminder + schedule row */}
            <Card>
              <div className="flex items-center gap-3 flex-wrap">
                {/* David 2026-12-24: shown until the job is completed; None also stops the review request. */}
                {!['completed', 'cancelled', 'deleted'].includes(jobData.status) && (
                <div className="flex items-center gap-2 flex-1 min-w-[180px]" data-testid="job-notifications">
                  <span className="text-base">{reminderMethod === 'none' ? '🔕' : '🔔'}</span>
                  {/* David 2026-12-17: changing it is the "Change customer notifications" switch (server enforced). */}
                  <select value={reminderMethod} onChange={handleReminderChange} disabled={!canDo('customer_alerts')}
                    className="flex-1 rounded-xl border border-hairline px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue bg-card min-h-[36px] disabled:opacity-60">
                    {REMINDER_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
                )}
                <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                  <span className="text-base">📅</span>
                  {jobData.scheduled_start ? (
                    <span className="text-sm text-ink font-medium">
                      {formatInJobZone(jobData.scheduled_start, jobData, 'MMM d, yyyy')}{' '}
                      {/* P2.19: arrival window when a distinct end is present */}
                      {jobData.scheduled_end && jobData.scheduled_end !== jobData.scheduled_start
                        ? `${formatInJobZone(jobData.scheduled_start, jobData, 'h:mm a')} – ${formatInJobZone(jobData.scheduled_end, jobData, 'h:mm a zzz')}`
                        : formatInJobZone(jobData.scheduled_start, jobData, 'h:mm a zzz')}
                    </span>
                  ) : (
                    // David 2026-12-25: "The creation date still shows on the job".
                    <span className="text-sm text-muted">Not scheduled
                      {jobData.created_at && <span className="block text-xs" data-testid="job-created">Created {formatInJobZone(jobData.created_at, jobData, 'MMM d, yyyy')}</span>}
                    </span>
                  )}
                </div>
              </div>
              {!['completed', 'cancelled', 'deleted'].includes(jobData.status) && (reminderMethod === 'none' || jobData.reminder_sent_at) && (
                <p className="text-xs text-muted mt-2" data-testid="job-notifications-note">
                  {reminderMethod === 'none' ? 'No appointment reminder and no review request for this job.' : 'Appointment reminder sent. Choose None to skip the review request.'}
                </p>
              )}
            </Card>

            {/* Section 4: Compact source | type | assigned row */}
            <Card>
              <div className="flex items-center gap-1 divide-x divide-hairline">
                <button onClick={() => navigate(`/jobs/${id}/edit`)}
                  className="flex-1 text-center py-2 min-h-[44px] hover:bg-background rounded-l-xl">
                  <p className="text-[10px] text-muted uppercase font-semibold">Source</p>
                  <p className="text-xs font-medium text-ink truncate px-1">
                    {/* David's 102: techs and partner companies see the company name (the server strips the source too). David 2026-12-17: real name, not "My Company". */}
                    {(canDo('see_job_source') && (jobData.job_source_name || jobData.ad_channel_name)) || jobData.job_company_name || user?.company_name || 'My Company'}
                  </p>
                  {/* David's 89: the chip shows the SOURCE's own rate (or its override), like Uleadz; same as Android */}
                  {canDo('see_job_source') && jobData.source_rate_pct != null && (
                    <p className="text-[10px] truncate px-1 text-purple-700">
                      {`Source rate: ${Number(jobData.source_rate_pct)}%${jobData.source_rate_overridden ? ' (overridden)' : ''}`}
                    </p>
                  )}
                </button>
                <button onClick={() => navigate(`/jobs/${id}/edit`)}
                  className="flex-1 text-center py-2 min-h-[44px] hover:bg-background">
                  <p className="text-[10px] text-muted uppercase font-semibold">Type</p>
                  <p className="text-xs font-medium text-ink truncate px-1">
                    {jobData.type ? (jobData.type.charAt(0).toUpperCase() + jobData.type.slice(1)) : '—'}
                  </p>
                </button>
                <button onClick={() => navigate(`/jobs/${id}/edit`)}
                  className="flex-1 text-center py-2 min-h-[44px] hover:bg-background rounded-r-xl">
                  <p className="text-[10px] text-muted uppercase font-semibold">Assigned</p>
                  <p className="text-xs font-medium text-ink truncate px-1">
                    {(jobData.tech_first || jobData.tech_last)
                      ? `${jobData.tech_first || ''} ${jobData.tech_last || ''}`.trim()
                      : jobData.roster_tech_name || 'Unassigned'}
                  </p>
                </button>
              </div>
              <DispatchLine dispatch={jobData.dispatch} canManage={can('jobs', 'full') && canDo('assign_techs')}
                onStart={() => offerAction('dispatch/start', 'Auto dispatch started')} onStop={() => offerAction('dispatch/stop', 'Auto dispatch stopped')} />
              {jobData.latest_offer && (
                <OfferLine offer={jobData.latest_offer} link={jobData.job_link} canManage={can('jobs', 'full')}
                  onResend={() => offerAction('link/resend', 'Sent again')} onRevoke={() => offerAction('link/revoke', 'Job link turned off')} onRestore={() => offerAction('link/restore', 'Job link turned on')} />
              )}
            </Card>

            {/* David's 102: manual messages to the outside source (closing, cancel, ...) */}
            {canDo('see_source_rates') && jobData.job_source_id && jobData.company_id === user?.company_id && (
              <SourceNoticeCard jobId={id} status={jobData.status} />
            )}
            {jobData.status === 'cancelled' && jobData.cancel_reason && (
              <Card><p className="text-xs text-muted uppercase font-semibold">Cancel reason</p><p className="text-sm text-ink mt-1 whitespace-pre-wrap">{jobData.cancel_reason}</p></Card>
            )}

            {/* Section 8: Send to Tech. David 2026-12-19: up here, between the source/type/assigned card and the customer. */}
            {!isDeletedOrCancelled && (
              <Button variant="outlined" onClick={() => setSendToModal(true)} className="w-full">
                📤 Send to Tech
              </Button>
            )}

            {/* Section 5: Customer */}
            {(jobData.customer_id || jobData.customer) && (
              <Card>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold text-blue uppercase tracking-wider">Customer</h3>
                  <Button variant="outlined" onClick={() => navigate(`/customers/${jobData.customer_id || jobData.customer?.id}`)}>
                    View
                  </Button>
                </div>
                {/* David's 81a: edit in place; each field saves when you leave it (top toast; History logs it). */}
                {can('customers', 'full') && !isPartnerReceiver && (
                  <div className="grid grid-cols-2 gap-2 mb-3">
                    <AutoSaveField label="First name" value={jobData.cust_first || ''} onSave={v => api.put(`/customers/${jobData.customer_id}`, { first_name: v, job_id: id }).then(refetch)} />
                    <AutoSaveField label="Last name" value={jobData.cust_last || ''} onSave={v => api.put(`/customers/${jobData.customer_id}`, { last_name: v, job_id: id }).then(refetch)} />
                    <AutoSaveField label="Phone" type="tel" value={jobData.cust_phone || ''} onSave={v => api.put(`/customers/${jobData.customer_id}`, { phone: v, job_id: id }).then(refetch)} />
                    <AutoSaveField label="Phone 2" type="tel" value={jobData.cust_phone2 || ''} onSave={v => api.put(`/customers/${jobData.customer_id}`, { phone2: v, job_id: id }).then(refetch)} />
                    <div className="col-span-2"><AutoSaveField label="Email" type="email" value={jobData.cust_email || ''} onSave={v => api.put(`/customers/${jobData.customer_id}`, { email: v, job_id: id }).then(refetch)} /></div>
                  </div>
                )}
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-muted text-sm">👤</span>
                    <span className="text-sm font-medium text-ink">
                      {[jobData.cust_first, jobData.cust_last].filter(Boolean).join(' ') || '—'}
                    </span>
                  </div>
                  {jobData.cust_phone && (
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-muted text-sm">📱</span>
                        <span className="text-sm text-ink">{formatPhone(jobData.cust_phone)}</span>
                      </div>
                      <a href={`tel:${jobData.cust_phone}`} className="text-blue text-lg min-h-[36px] flex items-center">📞</a>
                    </div>
                  )}
                  {jobData.cust_phone2 && (
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-muted text-sm">📱</span>
                        <span className="text-sm text-ink">{jobData.cust_phone2}</span>
                      </div>
                      <a href={`tel:${jobData.cust_phone2}`} className="text-blue text-lg min-h-[36px] flex items-center">📞</a>
                    </div>
                  )}
                  {jobData.cust_email && (
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-muted text-sm">✉️</span>
                        <span className="text-sm text-ink">{jobData.cust_email}</span>
                      </div>
                      <a href={`mailto:${jobData.cust_email}`} className="text-blue text-lg min-h-[36px] flex items-center">📧</a>
                    </div>
                  )}
                  {jobData.cust_type === 'commercial' && jobData.cust_contact_name && (
                    <p className="text-sm text-ink"><span className="text-muted">Contact:</span> {jobData.cust_contact_name}</p>
                  )}
                  {jobData.cust_address && (
                    <div className="flex items-center gap-2">
                      <span className="text-muted text-sm">📍</span>
                      <span className="text-sm text-ink">
                        {jobData.cust_type === 'commercial' && <span className="text-muted">Billing: </span>}
                        {jobData.cust_address}
                        {jobData.cust_city ? `, ${jobData.cust_city}` : ''}
                        {jobData.cust_state ? `, ${jobData.cust_state}` : ''}
                        {jobData.cust_zip ? ` ${jobData.cust_zip}` : ''}
                      </span>
                    </div>
                  )}
                </div>
              </Card>
            )}

            {/* QA#73: Linked Job card (go-back / follow-up reference), same as Android */}
            {jobData.linked_job_id && (
              <Card>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-semibold text-ink">Linked Job</p>
                  <Button variant="outlined" onClick={() => navigate(`/jobs/${jobData.linked_job_id}`)}>View</Button>
                </div>
                {jobData.linked_job_number && <p className="text-sm text-ink"><span className="text-muted">Job #</span> {jobData.linked_job_number}</p>}
                {jobData.linked_job_title && <p className="text-sm text-ink"><span className="text-muted">Title</span> {jobData.linked_job_title}</p>}
              </Card>
            )}

            {/* David's 81a/e: job details in place (address, schedule, follow-up; Duration removed 2026-12-19, the arrival-window end keeps its gap on reschedule). On a completed job
                money, technician and job type stay locked until it is reopened. */}
            {can('jobs', 'edit_self') && !isPartnerReceiver && (
              <Card>
                <SectionLabel>Job details</SectionLabel>
                {jobData.status === 'completed' && (
                  <p className="text-xs text-muted mb-2">This job is completed. Notes and contact details can still change; money, technician and job type are locked until the job is reopened.</p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div className="col-span-2"><AutoSaveField label="Address" value={jobData.address || ''} onSave={v => jobsApi.update(id, { address: v }).then(refetch)} /></div>
                  <AutoSaveField label="City" value={jobData.city || ''} onSave={v => jobsApi.update(id, { city: v }).then(refetch)} />
                  <AutoSaveField label="Zip" value={jobData.zip || ''} onSave={v => jobsApi.update(id, { zip: v }).then(refetch)} />
                  {/* David 2026-12-22: start AND arrival-window end, 15-minute steps, like New Job / Edit. */}
                  <div className="col-span-2 flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-muted">Scheduled</p>
                      <p className="text-sm text-ink" data-testid="sched-show">{jobData.scheduled_start
                        ? (jobData.scheduled_end && jobData.scheduled_end !== jobData.scheduled_start
                          ? `${formatInJobZone(jobData.scheduled_start, jobData, 'EEE MMM d, h:mm a')} – ${formatInJobZone(jobData.scheduled_end, jobData, 'h:mm a')}`
                          : formatInJobZone(jobData.scheduled_start, jobData, 'EEE MMM d, h:mm a'))
                        : 'not set'}</p>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setSchedOpen(true)} data-testid="sched-change">Change</Button>
                  </div>
                  <FollowUpLine job={jobData} onSave={async (body) => { await jobsApi.update(id, body); refetch(); }} />
                </div>
                {jobData.money_saved?.at && (
                  <p className="text-xs text-muted mt-2">Money saved by {jobData.money_saved.by || 'someone'} at {formatInJobZone(jobData.money_saved.at, jobData, 'MMM d, h:mm a')}</p>
                )}
              </Card>
            )}

            {/* Section 6: Job Site */}
            {address && (
              <Card>
                {jobData.address_verified === false && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2 mb-3">
                    <span className="text-amber-500 text-lg shrink-0">⚠️</span>
                    <div>
                      <div className="text-sm font-semibold text-amber-800">Address may be inaccurate</div>
                      <div className="text-xs text-amber-600">Please verify and re-save to update coordinates.</div>
                    </div>
                  </div>
                )}
                <div className="flex items-start gap-3">
                  <UpPin size={18} className="text-blue mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted font-medium uppercase mb-0.5">Job Site{jobData.service_location_name ? ` · ${jobData.service_location_name}` : ''}</p>
                    <p className="text-sm text-ink">
                      {address}
                      {jobData.city ? `, ${jobData.city}` : ''}
                      {jobData.state ? `, ${jobData.state}` : ''}
                      {jobData.zip ? ` ${jobData.zip}` : ''}
                    </p>
                    {jobData.service_location_note && <p className="text-xs text-muted mt-0.5">Note: {jobData.service_location_note}</p>}
                  </div>
                  <Button variant="ghost" onClick={handleNavigate}>
                    Navigate
                  </Button>
                </div>
              </Card>
            )}

            {/* QA#73: Line Items card, same as Android (named items only) */}
            {(jobData.line_items || []).filter(li => (li?.name || '').trim()).length > 0 && (
              <Card>
                <p className="text-sm font-semibold text-ink mb-2">Line Items</p>
                {(jobData.line_items || []).filter(li => (li?.name || '').trim()).map((li, i) => (
                  <div key={li.id || i} className="flex items-start justify-between py-1.5 border-b border-hairline last:border-0">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{li.name}</p>
                      <p className="text-xs text-muted">{Number(li.quantity ?? li.qty ?? 1)} x {formatCurrency(li.unit_price)}</p>
                    </div>
                    <p className="text-sm font-semibold text-ink ml-3">{formatCurrency(li.total ?? (Number(li.quantity ?? 1) * Number(li.unit_price || 0)))}</p>
                  </div>
                ))}
                <div className="flex justify-between pt-2">
                  <p className="font-bold">Total</p>
                  <p className="font-bold text-blue">{formatCurrency(jobData.subtotal ?? (jobData.line_items || []).reduce((t, li) => t + Number(li.total ?? (Number(li.quantity ?? 1) * Number(li.unit_price || 0))), 0))}</p>
                </div>
              </Card>
            )}

            {/* Section 7: Notes */}
            <div>
              <SectionLabel>Notes</SectionLabel>
              <Card>
                {/* David's 80/81: saves when you leave the field; the mic adds spoken text on top. */}
                <AutoSaveField label="" toastLabel="Notes" multiline mic value={jobData.notes || ''} placeholder="Add job notes..."
                  onSave={v => jobsApi.update(id, { notes: v }).then(() => { setNotes(v); refetch() })} />
              </Card>
            </div>

            {/* Section 9: Estimates */}
            <div>
              <SectionLabel>Estimates</SectionLabel>
              <div className="flex gap-2 mb-2">
                <Button variant="outlined" onClick={handleCreateEstimate} loading={mutating} className="flex-1">
                  + Create Estimate
                </Button>
              </div>
              {currentJobEstimates.length > 0 && (
                <Card>
                  <div className="space-y-2">
                    {currentJobEstimates.map(e => (
                      <button key={e.id} onClick={() => navigate(`/estimates/${e.id}`)}
                        className="w-full flex items-center justify-between text-left py-2 hover:bg-background rounded-lg px-1">
                        <div>
                          <p className="text-sm font-medium text-ink">{e.estimate_number || `EST-${e.id?.slice(0,6)}`}</p>
                          <p className="text-xs text-muted">{estimateTotalText(e)}</p>
                        </div>
                        <Badge status={e.status} label={e.status} />
                      </button>
                    ))}
                  </div>
                </Card>
              )}
            </div>

            {/* Section 10: Invoice */}
            <div>
              <SectionLabel>Invoice</SectionLabel>
              <Button onClick={handleAddToInvoice} loading={addingToInvoice} className="w-full mb-2">
                {jobInvoice ? 'View Invoice' : '+ Add to Invoice'}
              </Button>
              {invoiceLoading && <LoadingSpinner />}
              {jobInvoice && (
                <Card>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-semibold text-ink">{jobInvoice.invoice_number || `INV-${jobInvoice.id?.slice(0,6)}`}</p>
                    <Badge status={jobInvoice.status} label={jobInvoice.status} />
                  </div>
                  {(jobInvoice.line_items || []).map((item, i) => (
                    <div key={i} className="flex items-start gap-3 py-2 border-b border-hairline last:border-b-0">
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt=""
                          className="w-12 h-12 object-cover rounded-lg flex-shrink-0 bg-background"
                        />
                      ) : (
                        <div className="w-12 h-12 bg-background rounded-lg flex-shrink-0 flex items-center justify-center text-gray-300 text-sm">
                          📦
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-ink truncate">{item.name || '(unnamed)'}</p>
                        {item.description && (
                          <p className="text-xs text-muted line-clamp-2">{item.description}</p>
                        )}
                        <div className="flex items-center gap-2 text-xs text-muted mt-0.5">
                          {item.sku && <span>SKU: {item.sku}</span>}
                          {item.sku && <span>·</span>}
                          <span>{item.quantity || item.qty || 1} × {formatCurrency(item.unit_price || item.price || 0)}</span>
                        </div>
                      </div>
                      <span className="text-sm font-semibold text-ink flex-shrink-0 self-center">
                        {formatCurrency(item.total || item.amount || ((item.quantity || item.qty || 1) * (item.unit_price || item.price || 0)))}
                      </span>
                    </div>
                  ))}
                  {(jobInvoice.line_items || []).length > 0 && (
                    <div className="border-t border-hairline pt-2 mt-1 flex justify-between text-sm font-bold">
                      <span>Total</span>
                      <span>{formatCurrency(jobInvoice.total)}</span>
                    </div>
                  )}
                </Card>
              )}
            </div>

            {/* Section 11: Before / After photos — card with bordered boxes (FIX 6) */}
            <Card>
              <div className="grid grid-cols-2 gap-3">
                {/* David's 76 (2026-12-13): looks and works like Android JobScreens.kt: a Before and an
                    After column, each photo full width and square with a delete X (confirm first, QA#72),
                    and under them two framed buttons: Camera (opens the phone camera) and Gallery. */}
                {[["before", beforePhotos], ["after", afterPhotos]].map(([kind, photos]) => (
                  <div key={kind} className="min-w-0">
                    <p className="text-sm font-semibold text-ink mb-1.5">{kind === "before" ? "Before" : "After"}</p>
                    <div className="flex flex-col gap-1.5">
                      {photos.map((photo, i) => (
                        <div key={photo?.id || i} className="relative w-full aspect-square">
                          <button onClick={() => setLightbox({ photos, index: i })} className="w-full h-full">
                            <img src={photo?.url || photo} alt="" className={`w-full h-full object-cover rounded-lg ${(jobData?.portal_hidden_photos || []).includes(photo?.url || photo) ? 'opacity-50' : ''}`} />
                          </button>
                          <button onClick={() => togglePortalPhoto(photo)}
                            aria-label={(jobData?.portal_hidden_photos || []).includes(photo?.url || photo) ? 'Show on customer portal' : 'Hide from customer portal'}
                            title={(jobData?.portal_hidden_photos || []).includes(photo?.url || photo) ? 'Hidden from the customer portal. Tap to show.' : 'Shows on the customer portal. Tap to hide.'}
                            className={`absolute bottom-1 left-1 h-6 px-1.5 rounded-full text-white text-[10px] flex items-center gap-1 ${(jobData?.portal_hidden_photos || []).includes(photo?.url || photo) ? 'bg-red-600/80' : 'bg-black/40'}`}>
                            <EyeOff size={11} />{(jobData?.portal_hidden_photos || []).includes(photo?.url || photo) ? 'Hidden' : 'Portal'}
                          </button>
                          {(photo?.filename || photo?.id) && (
                            <button onClick={() => setPhotoToDelete(photo)} aria-label="Delete photo"
                              className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/40 text-white flex items-center justify-center">
                              <X size={12} />
                            </button>
                          )}
                        </div>
                      ))}
                      {queuedPhotos.filter(p => p.purpose === `${kind}_photo`).map(p => <QueuedPhotoTile key={p.id} item={p} />)}
                      <div className="flex gap-1.5">
                        <label className={`flex-1 h-11 flex items-center justify-center rounded-lg border border-hairline text-muted cursor-pointer active:bg-background`} aria-label={`Take ${kind} photo with the camera`}>
                          <Camera size={20} />
                          <input type="file" accept="image/*" capture="environment" className="hidden"
                            onChange={e => handlePhotoUpload(e, kind)} />
                        </label>
                        <label className={`flex-1 h-11 flex items-center justify-center rounded-lg border border-hairline text-muted cursor-pointer active:bg-background`} aria-label={`Choose ${kind} photo from the gallery`}>
                          <ImageIcon size={20} />
                          <input type="file" accept="image/*" className="hidden"
                            onChange={e => handlePhotoUpload(e, kind)} />
                        </label>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* Partner Permissions — mirror Android (JobScreens.kt:1870): editable when YOU sent
                this job to a partner (sent_to set, you're the sender). Toggles → PUT /jobs/:id. */}
            {isPartnerSender && (
              <Card className="mt-3">
                <h3 className="text-sm font-semibold text-ink">Partner Permissions</h3>
                <p className="text-xs text-muted mb-2">Control what the partner company can do with this job.</p>
                <div className="divide-y divide-hairline">
                  {TECH_PERM_KEYS.map(([key, label]) => (
                    <div key={key} className="flex items-center justify-between py-2 min-h-[44px]">
                      <span className="text-sm text-ink">{label}</span>
                      <Toggle checked={!!techPerms?.[key]} onChange={e => handleTechPermToggle(key, e.target.checked)} />
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Section 10b: Profit Allocation. David 2026-12-19: down here with the closing (after the photos, above Add Parts / Charge Payment). QA#73: money field, office roles only (same as Android). */}
            {!isTech && <div>
              <SectionLabel>Profit Allocation</SectionLabel>
              <Card>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-ink">
                      {jobData?.profit_override ? 'Custom split' : 'Default split'}
                    </div>
                    {jobData?.profit_override && (jobData?.override_tech_amount != null || jobData?.override_source_amount != null
                      || jobData?.override_parts != null || jobData?.override_fees != null || jobData?.override_custom_fee != null) ? (
                      <div className="text-xs text-muted mt-1">
                        {[
                          jobData.override_source_amount != null ? `Source ${formatCurrency(jobData.override_source_amount)}` : jobData.override_source_pct != null ? `Source ${Number(jobData.override_source_pct)}%` : null,
                          jobData.override_tech_amount != null ? `Tech ${formatCurrency(jobData.override_tech_amount)}` : jobData.override_tech_pct != null ? `Tech ${Number(jobData.override_tech_pct)}%` : null,
                          jobData.override_parts != null ? `Parts ${formatCurrency(jobData.override_parts)}` : null,
                          jobData.override_fees != null ? `Card fee ${formatCurrency(jobData.override_fees)}` : null,
                          jobData.override_custom_fee != null ? `${jobData.override_custom_fee_label || 'Other fee'} ${formatCurrency(jobData.override_custom_fee)}` : null,
                        ].filter(Boolean).join(' · ')}{' · '}Company keeps the rest
                      </div>
                    ) : jobData?.profit_override
                      && jobData?.override_source_pct != null
                      && jobData?.override_tech_pct != null ? (
                      (() => {
                        const src = parseFloat(jobData.override_source_pct);
                        const tech = parseFloat(jobData.override_tech_pct);
                        const sum = src + tech;
                        const fmt = (n) => n.toFixed(2).replace(/\.00$/, '');
                        if (sum > 100) {
                          return (
                            <div className="text-xs text-red-600 mt-1 font-medium">
                              Source {fmt(src)}% + Tech {fmt(tech)}% = {fmt(sum)}% (exceeds 100%). Adjust before completing.
                            </div>
                          );
                        }
                        return (
                          <div className="text-xs text-muted mt-1">
                            Source {fmt(src)}%
                            {' · '}Tech {fmt(tech)}%
                            {' · '}Company {fmt(100 - sum)}%
                          </div>
                        );
                      })()
                    ) : (
                      <div className="text-xs text-muted mt-1">
                        From source + tech defaults
                      </div>
                    )}
                  </div>
                  <Button variant="outlined" onClick={openProfitModal}>Edit</Button>
                </div>
                {/* David 2026-12-18 (2): the split this closed job posted to the tech's report. */}
                {split && (
                  <div data-testid="job-split" className="border-t border-hairline mt-3 pt-3 space-y-1 text-sm">
                    {[
                      ['Collected', formatCurrency(split.gross_job_total)],
                      ['- Parts', formatCurrency(split.material_cost)],
                      ['- Card fee', formatCurrency(split.fees)],
                      Number(split.custom_fee) > 0 ? ['- Other fee', formatCurrency(split.custom_fee)] : null,
                    ].filter(Boolean).map(([l, v]) => (
                      <div key={l} className="flex justify-between"><span className="text-muted">{l}</span><span className="text-ink">{v}</span></div>
                    ))}
                    <div className="flex justify-between font-semibold border-t border-hairline pt-1"><span className="text-ink">Net</span><span className="text-ink">{formatCurrency(split.net_profit)}</span></div>
                    {split.source_cost != null && Number(split.source_cost) !== 0 && (
                      <div className="flex justify-between"><span className="text-muted">Source{split.source_pct_used != null ? ` (${Number(split.source_pct_used)}%)` : ''}</span><span className="text-ink">{formatCurrency(split.source_cost)}</span></div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-muted">Tech: {split.tech_name || 'Tech'}{split.is_roster ? ' (roster)' : ''}{split.tech_pct_used != null ? `, ${Number(split.tech_pct_used)}%` : ''}</span>
                      <span className="text-ink">{formatCurrency(split.tech_profit)}</span>
                    </div>
                    <div className="flex justify-between"><span className="text-muted">Company</span><span className="text-ink">{formatCurrency(split.company_profit)}</span></div>
                    {Number(split.tech_collected) > 0 && (
                      <div className="flex justify-between"><span className="text-muted">The tech collected</span><span className="text-ink">{formatCurrency(split.tech_collected)}</span></div>
                    )}
                    {/* David 2026-12-23: who owes whom, worked out on the server from the tech report's balance. */}
                    <p className={`text-xs font-semibold ${split.paid || split.direction === 'even' ? 'text-green-700' : 'text-orange-700'}`} data-testid="job-split-paid">
                      {split.settle_text || (split.paid ? 'Paid' : 'Not paid yet')}{split.overridden ? ' (custom split)' : ''}
                    </p>
                  </div>
                )}
              </Card>
            </div>}

            {/* Section 12: Add Parts + Charge Payment in one row; the parts list shows under it once a part exists (David 2026-12-19: no empty "No parts added"). */}
            <div>
              {!isDeletedOrCancelled && (
              <div className="flex gap-3">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setPartsModal(true); setPartForm({ name: '', cost: '', provider: partChoices[0] || 'company' });
                    jobsApi.partOptions(id).then(r => {
                      const list = r.data?.providers?.length ? r.data.providers : ['company'];
                      setPartChoices(list); setPartForm(f => ({ ...f, provider: list.includes(f.provider) ? f.provider : list[0] }));
                    }).catch(() => {});
                  }}
                  className="flex-1">
                  🔩 Add Parts
                </Button>
                {/* David 2026-12-18 (2): Charge Payment always shows on an open job. An unpaid invoice
                    takes the normal payment; no invoice (or a paid one) opens Manual closing. */}
                {hasUnpaidInvoice && can('payments_refunds','edit_self') ? (
                  <Button
                    variant="ghost"
                    onClick={() => setDepositModal(true)}
                    data-testid="charge-payment-btn"
                    className="flex-1">
                    💳 Charge Payment
                  </Button>
                ) : canManualClose && !invoiceLoading ? (
                  <Button
                    variant="ghost"
                    onClick={() => setManualClose(true)}
                    data-testid="charge-payment-btn"
                    className="flex-1">
                    💳 Charge Payment
                  </Button>
                ) : null}
              </div>
              )}
              {parts.length > 0 && (
                <Card className="mt-3">
                  <div className="space-y-2">
                    {parts.map(p => (
                      <div key={p.id} className="flex items-center justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-ink truncate">{p.name}</p>
                          <p className="text-xs text-muted">{p.provider === 'tech' ? 'Tech supplies' : p.provider === 'source' ? 'Job source supplied (paid back to the source)' : 'Company supplies'}</p>
                        </div>
                        <p className="text-sm font-semibold">{formatCurrency(p.cost)}</p>
                        <button onClick={() => handleDeletePart(p.id)}
                          className="p-1 text-gray-300 hover:text-red-500 min-w-[32px] min-h-[32px] flex items-center justify-center">
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                    <div className="border-t border-hairline pt-2 flex justify-between text-sm font-bold">
                      <span>Parts Total</span>
                      <span>{formatCurrency(parts.reduce((s,p) => s + Number(p.cost||0), 0))}</span>
                    </div>
                  </div>
                </Card>
              )}
            </div>

            {/* Section 13: Bottom action row.
                QA#43: Send Receipt / Cancel / Completed only while the job is still open, same as
                Android (hidden for completed, cancelled, deleted). Re-completing a finished job re-ran
                earnings + the job_completed automation; Cancel could revive nothing useful. */}
            <div className="flex gap-2 flex-wrap">
              {!isDeletedOrCancelled && jobData.status !== 'completed' && (
                <>
                  <Button variant="outlined" onClick={handleSendReceipt} aria-label="Send receipt" className="flex-1 text-sm min-h-[48px]">
                    {/* David 2026-12-24: the receipt with a $ says what is sent. Same icon on Android. */}
                    <Receipt size={18} className="text-pearl-brass flex-shrink-0" aria-hidden="true" />Send
                  </Button>
                  <Button variant="danger" onClick={handleCancelJob} className="flex-1 text-sm min-h-[48px]">
                    Cancel Job
                  </Button>
                  <Button variant="success" onClick={() => setShowComplete(true)}
                    className="flex-1 text-sm min-h-[48px]">
                    ✅ Completed
                  </Button>
                  {/* David 2026-12-19: no separate Close by hand button; Charge Payment opens Manual closing. */}
                </>
              )}
              {jobData.status === 'deleted' && (
                <Button variant="warning" onClick={handleRestoreJob} className="flex-1 text-sm min-h-[48px]">
                  ♻️ Restore
                </Button>
              )}
            </div>
          </>
        )}

        {/* ─── HISTORY TAB ──────────────────────────────────────────────────── */}
        {activeTab === 'history' && canViewHistory && (
          <div className="space-y-2">
            {canJobHistory && <JobEventsCard events={events} onLoad={loadEvents} />}
            {canCustHistory && [
              { key: 'past_jobs', label: '📋 Past Jobs' },
              { key: 'estimates', label: '📄 Estimates' },
              { key: 'invoices',  label: '🧾 Invoices'  },
              { key: 'notes',     label: '📝 Notes'     },
              { key: 'photos',    label: '📸 Photos'    },
            ].map(({ key, label }) => (
              <Card key={key}>
                <button onClick={() => toggleHistSection(key)}
                  className="w-full flex items-center justify-between min-h-[44px]">
                  <span className="font-semibold text-ink text-sm">{label}</span>
                  <UpChevronDown size={16} className={`text-muted transition-transform ${histOpen[key] ? 'rotate-180' : ''}`} />
                </button>
                {histOpen[key] && (
                  <div className="mt-3 pt-3 border-t border-hairline">
                    {key === 'past_jobs' && (
                      histLoading[key] ? <LoadingSpinner /> :
                      pastJobs.length === 0 ? <p className="text-sm text-muted py-2 text-center">No other jobs for this customer</p> :
                      <div className="space-y-2">
                        {pastJobs.map(j => (
                          <button key={j.id} onClick={() => navigate(`/jobs/${j.id}`)}
                            className="w-full flex items-center justify-between text-left py-2 hover:bg-background rounded-lg px-1">
                            <div>
                              <p className="text-sm font-medium text-ink">#{j.job_number} · {j.title}</p>
                              {j.scheduled_start && <p className="text-xs text-muted">{formatInJobZone(j.scheduled_start, j.effective_timezone ? j : jobData, 'MMM d, yyyy')}</p>}
                            </div>
                            <Badge status={j.status} label={j.status?.replace(/_/g,' ')} />
                          </button>
                        ))}
                      </div>
                    )}
                    {key === 'estimates' && (
                      histLoading[key] ? <LoadingSpinner /> :
                      jobEstimates.length === 0 ? <p className="text-sm text-muted py-2 text-center">No estimates</p> :
                      <div className="space-y-2">
                        {jobEstimates.map(e => (
                          <button key={e.id} onClick={() => navigate(`/estimates/${e.id}`)}
                            className="w-full flex items-center justify-between text-left py-2 hover:bg-background rounded-lg px-1">
                            <div>
                              <p className="text-sm font-medium text-ink">{e.estimate_number || `EST-${e.id?.slice(0,6)}`}</p>
                              <p className="text-xs text-muted">{estimateTotalText(e)}</p>
                            </div>
                            <Badge status={e.status} label={e.status} />
                          </button>
                        ))}
                      </div>
                    )}
                    {key === 'invoices' && (
                      histLoading[key] ? <LoadingSpinner /> :
                      jobInvoices.length === 0 ? <p className="text-sm text-muted py-2 text-center">No invoices</p> :
                      <div className="space-y-2">
                        {jobInvoices.map(inv => (
                          <button key={inv.id} onClick={() => navigate(`/invoices/${inv.id}`)}
                            className="w-full flex items-center justify-between text-left py-2 hover:bg-background rounded-lg px-1">
                            <div>
                              <p className="text-sm font-medium text-ink">{inv.invoice_number || `INV-${inv.id?.slice(0,6)}`}</p>
                              <p className="text-xs text-muted">{formatCurrency(inv.total)}</p>
                            </div>
                            <Badge status={inv.status} label={inv.status} />
                          </button>
                        ))}
                      </div>
                    )}
                    {key === 'notes' && (
                      histLoading[key] ? <LoadingSpinner /> :
                      histNotes.length === 0 ? <p className="text-sm text-muted text-center py-2">No notes on other jobs</p> :
                      <div className="space-y-3">
                        {histNotes.map(n => (
                          <button key={n.id} onClick={() => navigate(`/jobs/${n.job_id}`)} className="w-full text-left hover:bg-background rounded-lg px-1 py-1">
                            <p className="text-xs text-muted">#{n.job_number}{n.job_title ? ` · ${n.job_title}` : ''}{n.created_at ? ` · ${formatInJobZone(n.created_at, jobData, 'MMM d, yyyy')}` : ''}</p>
                            <p className="text-sm text-ink whitespace-pre-wrap">{n.content}</p>
                          </button>
                        ))}
                      </div>
                    )}
                    {key === 'photos' && (
                      histLoading[key] ? <LoadingSpinner /> :
                      histPhotos.length === 0 ? <p className="text-sm text-muted text-center py-2">No photos on other jobs</p> :
                      <div className="grid grid-cols-3 gap-2">
                        {histPhotos.map((photo, i) => (
                          <button key={photo.id || i} onClick={() => setLightbox({ photos: histPhotos, index: i })}
                            className="aspect-square w-full rounded-xl overflow-hidden bg-background relative">
                            <img src={photo.url} alt="" className="w-full h-full object-cover" />
                            <span className="absolute bottom-0 left-0 right-0 text-[10px] text-white bg-black/50 px-1 truncate">#{photo.job_number} · {photo.purpose === 'after_photo' ? 'After' : 'Before'}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}

        {/* ─── MESSAGES TAB ─────────────────────────────────────────────────── */}
        {activeTab === 'messages' && (
          <div className="flex flex-col" style={{ minHeight: '400px' }}>
            <div className="flex-1 space-y-3 pb-4">
              {messagesLoading ? <LoadingSpinner /> :
               jobMessages.length === 0 ? (
                <p className="text-center text-muted text-sm py-8">No messages for this job yet.</p>
               ) : (
                jobMessages.map((msg, i) => {
                  const isOutbound = msg.direction === 'outbound' || msg.type === 'outbound';
                  return (
                    <div key={msg.id||i} className={`flex ${isOutbound ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 ${
                        isOutbound ? 'bg-blue text-white rounded-br-sm' : 'bg-background text-ink rounded-bl-sm'
                      }`}>
                        <p className="text-sm">{msg.body||msg.message}</p>
                        <p className={`text-[10px] mt-1 ${isOutbound ? 'text-blue-200' : 'text-muted'}`}>
                          {msg.created_at ? format(new Date(msg.created_at), 'h:mm a') : ''}
                          {isOutbound && ['failed', 'undelivered'].includes(msg.status) && <span className="ml-1 font-semibold text-white"> · Not sent</span>}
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
                <input type="text" value={messageBody} onChange={e => setMessageBody(e.target.value)}
                  onFocus={e => { const el = e.target; setTimeout(() => el.scrollIntoView({ block: 'center' }), 300); }}
                  placeholder="Type a message..."
                  className="flex-1 min-w-0 rounded-full border border-hairline px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px]" />
                {/* David's 105: speak the message instead of typing */}
                <MicButton label="Speak your message" onText={(t) => setMessageBody(b => (b.trim() ? `${b.trimEnd()} ${t}` : t))} />
                <button type="submit" disabled={sendingMsg || !messageBody.trim()}
                  className="w-11 h-11 bg-[#A9812E] text-pearl hover:bg-[#8A6A3B] rounded-full flex items-center justify-center disabled:opacity-50">
                  <UpSend size={18} />
                </button>
              </form>
            ) : (
              <p className="text-xs text-muted text-center pt-3 border-t border-hairline">
                No SMS conversation linked to this job.
              </p>
            )}
          </div>
        )}
      </div>

      {/* ── Modals ─────────────────────────────────────────────────────────── */}

      {/* Add Line Item */}
      <Modal isOpen={addItemModal} onClose={() => { setAddItemModal(false); setPbSearch(''); setPbResults([]); }}
        title="Add Charge"
        footer={
          <>
            <Button variant="outlined" onClick={() => { setAddItemModal(false); setPbSearch(''); setPbResults([]); }}>Cancel</Button>
            <Button loading={addingItem} onClick={handleAddLineItem}>Add</Button>
          </>
        }>
        <div className="space-y-4">
          <div className="relative">
            <Input label="Search pricebook or enter name"
              value={pbSearch}
              onChange={e => { handlePbSearch(e.target.value); setNewItem(prev => ({ ...prev, name: e.target.value })); }}
              placeholder="AC filter, labor..." />
            {pbSearching && <p className="text-xs text-muted mt-1">Searching...</p>}
            {pbResults.length > 0 && (
              <div className="absolute z-20 left-0 right-0 top-full mt-1 bg-card border border-hairline rounded-xl shadow-lg overflow-hidden">
                {pbResults.map(item => (
                  <button key={item.id||item._id} type="button" onClick={() => selectPbItem(item)}
                    className="w-full text-left px-4 py-3 hover:bg-background text-sm border-b last:border-0 flex items-center justify-between">
                    <span className="font-medium">{item.name}</span>
                    <span className="text-muted">${Number(item.unit_price||item.price||0).toFixed(2)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-sm font-medium text-ink mb-1">Qty</p>
              <StepperInput value={newItem.qty} min={1} onChange={v => setNewItem(prev => ({ ...prev, qty: v }))} />
            </div>
            <Input label="Unit Price ($)" type="number" value={newItem.unit_price}
              onChange={e => setNewItem(prev => ({ ...prev, unit_price: e.target.value }))} placeholder="0.00" />
          </div>
        </div>
      </Modal>

      {/* Add Part */}
      <Modal isOpen={partsModal} onClose={() => setPartsModal(false)} title="Add Part"
        footer={
          <>
            <Button variant="outlined" onClick={() => setPartsModal(false)}>Cancel</Button>
            <Button loading={savingPart} onClick={handleSavePart}>Add Part</Button>
          </>
        }>
        <div className="space-y-3">
          <Input label="Part Name *" value={partForm.name}
            onChange={e => setPartForm(prev => ({ ...prev, name: e.target.value }))}
            placeholder="e.g. Capacitor 35/5 MFD" />
          <Input label="Cost ($)" type="number" value={partForm.cost}
            onChange={e => setPartForm(prev => ({ ...prev, cost: e.target.value }))}
            placeholder="0.00" />
          <div>
            <p className="text-sm font-medium text-ink mb-2">Supplied by</p>
            <div className="flex gap-2">
              {[
                { v: 'company', label: 'Company' },
                { v: 'tech',    label: 'Tech'    },
                { v: 'source',  label: 'Job source' },
              ].filter(o => partChoices.includes(o.v)).map(({ v, label }) => (
                <button key={v} type="button"
                  onClick={() => setPartForm(prev => ({ ...prev, provider: v }))}
                  className={`flex-1 py-2 rounded-xl text-sm font-medium border min-h-[44px] ${
                    partForm.provider === v
                      ? 'bg-blue text-white border-blue'
                      : 'bg-card text-ink border-hairline'
                  }`}>{label}</button>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* Status */}
      {/* QA#73: completion details + Confirm (sender, partner job, pending), Android parity */}
      <Modal isOpen={showCompletion && !!completion} onClose={() => setShowCompletion(false)} title="Completion Details">
        {completion && (
          <div className="space-y-2 text-sm">
            {jobData?.agreement_id != null && (
              <div className="rounded-xl border border-hairline p-3 space-y-1">
                {Number(completion.parts_amount) > 0 && (
                  <div className="flex justify-between"><span className="text-muted">Parts ({completion.parts_sender != null || completion.parts_receiver != null
                    ? `sending company ${formatCurrency(completion.parts_sender || 0)}, partner ${formatCurrency(completion.parts_receiver || 0)}, paid back`
                    : (completion.parts_paid_by || '-')})</span><span>-{formatCurrency(completion.parts_amount)}</span></div>
                )}
                {Number(completion.cc_fee_amount) > 0 && (
                  <div className="flex justify-between"><span className="text-muted">CC Fee ({completion.fee_sender > 0 ? 'sending company, paid back' : completion.fee_receiver > 0 ? 'partner, paid back' : (completion.cc_fee_paid_by || '-')})</span><span>-{formatCurrency(completion.cc_fee_amount)}</span></div>
                )}
                <div className="flex justify-between border-t border-hairline pt-1"><span className="text-muted">Net after deductions</span><span>{formatCurrency(completion.net_after_deductions)}</span></div>
                <div className="flex justify-between font-semibold border-t border-hairline pt-1"><span>Sender earns</span><span className="text-blue">{formatCurrency(completion.sender_earns)}</span></div>
                <div className="flex justify-between font-semibold"><span>Receiver earns</span><span className="text-green-700">{formatCurrency(completion.receiver_earns)}</span></div>
              </div>
            )}
            {completion.submitter_first && <p className="text-xs text-muted">Submitted by: {`${completion.submitter_first} ${completion.submitter_last || ''}`.trim()}</p>}
            {completion.confirmer_first && <p className="text-xs text-muted">Confirmed by: {`${completion.confirmer_first} ${completion.confirmer_last || ''}`.trim()}</p>}
            {completion.notes && <p className="text-sm">Notes: {completion.notes}</p>}
            {completion.status === 'pending' && isPartnerSender && jobData?.agreement_id != null && (
              <Button className="w-full" loading={confirmingCompletion} onClick={handleConfirmCompletion}>Confirm Completion</Button>
            )}
          </div>
        )}
      </Modal>

      {/* QA#72: confirm photo delete */}
      <Modal isOpen={!!photoToDelete} onClose={() => setPhotoToDelete(null)} title="Delete photo?">
        <p className="text-sm text-muted mb-4">This removes the photo from the job. This cannot be undone.</p>
        <div className="flex gap-3">
          <Button variant="outlined" onClick={() => setPhotoToDelete(null)} className="flex-1">Cancel</Button>
          <Button variant="danger" onClick={confirmDeletePhoto} className="flex-1">Delete</Button>
        </div>
      </Modal>

      <Modal isOpen={statusModal} onClose={() => setStatusModal(false)} title="Update Status">
        <div className="space-y-2">
          {JOB_STATUSES.map(s => (
            <button key={s.value} onClick={() => handleStatusChange(s.value)}
              className={`w-full text-left px-4 py-3 rounded-xl transition-colors min-h-[44px] flex items-center gap-3 ${
                jobData.status === s.value ? 'bg-blue-50 text-blue font-semibold' : 'hover:bg-background text-ink'
              }`}>
              <Badge status={s.value} label={s.label} />
            </button>
          ))}
        </div>
      </Modal>

      {/* Cancel job (David's 102: asks why) */}
      <Modal isOpen={cancelModal} onClose={() => setCancelModal(false)} title="Cancel job?"
        footer={
          <>
            <Button variant="outlined" onClick={() => setCancelModal(false)}>Keep job</Button>
            <Button variant="danger" loading={mutating} onClick={confirmCancelJob}>Cancel job</Button>
          </>
        }>
        <label className="block text-xs font-semibold text-ink mb-1">Reason (optional)</label>
        <textarea className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
          rows={3} placeholder="e.g. Customer called off, fixed it themselves" value={cancelReason}
          onChange={e => setCancelReason(e.target.value)} aria-label="Cancel reason" />
      </Modal>

      {/* Dispatch */}
      <Modal isOpen={dispatchModal} onClose={() => setDispatchModal(false)} title="Dispatch Tech"
        footer={
          <>
            <Button variant="outlined" onClick={() => setDispatchModal(false)}>Cancel</Button>
            <Button loading={mutating} onClick={handleDispatch}>Dispatch</Button>
          </>
        }>
        <p className="text-ink">Dispatch tech to {[jobData.cust_first, jobData.cust_last].filter(Boolean).join(' ') || jobData.customer_name || 'the customer'}? They will receive an ETA notification.</p>
      </Modal>

      {/* Arrived (QA#103: confirm first, same text as Android) */}
      <Modal isOpen={showArrivedConfirm} onClose={() => setShowArrivedConfirm(false)} title="Mark as Arrived?"
        footer={
          <>
            <Button variant="outlined" onClick={() => setShowArrivedConfirm(false)}>Cancel</Button>
            <Button variant="success" loading={arriving} onClick={async () => { await handleArrived(); setShowArrivedConfirm(false); }}>Arrived</Button>
          </>
        }>
        <p className="text-ink">This will notify {[jobData.cust_first, jobData.cust_last].filter(Boolean).join(' ') || 'the customer'} that you have arrived and update the job status to In Progress.</p>
      </Modal>

      {/* Send To */}
      <Modal isOpen={sendToModal} onClose={() => { setSendToModal(false); setSelectedRecipient(null); }}
        title="Send To"
        footer={
          <>
            <Button variant="outlined" onClick={() => { setSendToModal(false); setSelectedRecipient(null); }}>Cancel</Button>
            <Button loading={sendingTo} disabled={!selectedRecipient} onClick={handleSendTo}>Send</Button>
          </>
        }>
        {sendToLoading ? <LoadingSpinner /> :
         sendToRecipients.length === 0 ? (
          <p className="text-muted text-sm text-center py-4">No recipients available.</p>
         ) : (
          <div className="space-y-4">
            {sendToRecipients.some(r => r.type !== 'partner') && (
              <div>
                <p className="text-xs font-semibold text-muted uppercase mb-2">Technicians</p>
                {sendToRecipients.filter(r => r.type !== 'partner').map(r => (
                  <button key={r.id} onClick={() => { setSelectedRecipient(r); setSendMethod('sms'); }}
                    className={`w-full text-left px-4 py-3 rounded-xl mb-1 flex items-center gap-3 transition-colors border ${
                      selectedRecipient?.id === r.id ? 'bg-blue-50 border-blue' : 'bg-background border-transparent hover:bg-background'
                    }`}>
                    <div className="w-8 h-8 rounded-full bg-blue text-white flex items-center justify-center text-sm font-semibold shrink-0">
                      {(r.name||'?')[0].toUpperCase()}
                    </div>
                    <div>
                      <p className="font-medium text-sm text-ink">{r.name}</p>
                      <p className="text-xs text-muted">SMS / Email</p>
                    </div>
                  </button>
                ))}
                {(selectedRecipient?.type === 'roster_tech' || selectedRecipient?.type === 'app_user') && (
                  <div className="flex gap-2 mt-2">
                    {['sms','email','both'].map(m => (
                      <button key={m} onClick={() => setSendMethod(m)}
                        className={`flex-1 py-2 rounded-xl text-sm font-medium border min-h-[44px] ${
                          sendMethod === m ? 'bg-blue text-white border-blue' : 'bg-card text-ink border-hairline'
                        }`}>
                        {m.charAt(0).toUpperCase()+m.slice(1)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {sendToRecipients.some(r => r.type === 'partner') && (
              <div>
                <p className="text-xs font-semibold text-muted uppercase mb-2">Network Partners</p>
                {sendToRecipients.filter(r => r.type === 'partner').map(r => (
                  <button key={r.id} onClick={() => setSelectedRecipient(r)}
                    className={`w-full text-left px-4 py-3 rounded-xl mb-1 flex items-center gap-3 transition-colors border ${
                      selectedRecipient?.id === r.id ? 'bg-blue-50 border-blue' : 'bg-background border-transparent hover:bg-background'
                    }`}>
                    <div className="w-8 h-8 rounded-full bg-purple-100 text-purple-600 flex items-center justify-center text-sm font-semibold shrink-0">
                      {(r.name||'?')[0].toUpperCase()}
                    </div>
                    <p className="font-medium text-sm text-ink">{r.name}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
         )}
      </Modal>

      {/* Complete Job */}
      <Modal isOpen={showComplete} onClose={() => setShowComplete(false)} title="Complete Job"
        footer={
          <>
            <Button variant="outlined" onClick={() => setShowComplete(false)}>Cancel</Button>
            <Button variant="success" loading={completing} onClick={handleCompleteJob}>Complete Job</Button>
          </>
        }>
        <div className="space-y-4">
          {isPartnerJob && (
            <>
              {/* Parts */}
              <div>
                {listParts ? (
                  <div className="rounded-xl border border-hairline p-3 text-sm text-ink">
                    <p className="font-semibold">Parts from the job's parts list</p>
                    {partnerParts.items.map((it, i) => (
                      <div key={i} className="flex justify-between text-muted"><span>{it.name} ({it.side === 'sender' ? 'sending company' : 'partner'})</span><span>{formatCurrency(it.cost)}</span></div>
                    ))}
                    <p className="text-xs text-muted mt-1">Each side gets its parts back before the split.</p>
                  </div>
                ) : (<>
                <label className="block text-xs font-semibold text-ink mb-1">Who provided parts?</label>
                <div className="flex gap-2">
                  {[['sender','Company'],['receiver','Technician'],['none','No Parts']].map(([v, lbl]) => (
                    <button key={v} type="button" onClick={() => setPartsPaidBy(v)}
                      className={`flex-1 px-3 py-2 rounded-xl border text-base min-h-[44px] transition-colors ${
                        partsPaidBy === v ? 'bg-blue text-white border-blue' : 'bg-card text-ink border-hairline'
                      }`}>{lbl}</button>
                  ))}
                </div>
                {partsPaidBy !== 'none' && (
                  <div className="relative mt-2">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted">$</span>
                    <input inputMode="decimal" value={partsAmount}
                      onChange={e => setPartsAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                      placeholder="Parts Amount"
                      className="w-full border border-hairline rounded-xl pl-7 pr-4 py-3 text-base min-h-[44px] focus:outline-none focus:ring-2 focus:ring-blue" />
                  </div>
                )}
                <p className="text-xs text-muted mt-1">Tip: add parts to the job's parts list and they are used here, paid back to whoever bought them.</p>
                </>)}
              </div>

              {/* Payment Collection */}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Who collected payment?</label>
                <div className="flex gap-2">
                  {[['sender','Sender'],['receiver','Receiver']].map(([v, lbl]) => (
                    <button key={v} type="button" onClick={() => setPaymentCollectedBy(v)}
                      className={`flex-1 px-3 py-2 rounded-xl border text-base min-h-[44px] transition-colors ${
                        paymentCollectedBy === v ? 'bg-blue text-white border-blue' : 'bg-card text-ink border-hairline'
                      }`}>{lbl}</button>
                  ))}
                </div>
              </div>

              {/* CC Fee */}
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-ink">CC processing fee?</span>
                  <Toggle checked={hasCcFee} onChange={e => setHasCcFee(e.target.checked)} />
                </div>
                {hasCcFee && (
                  <div className="mt-2 space-y-2">
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted">$</span>
                      <input inputMode="decimal" value={ccFeeAmount}
                        onChange={e => setCcFeeAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                        placeholder="CC Fee Amount"
                        className="w-full border border-hairline rounded-xl pl-7 pr-4 py-3 text-base min-h-[44px] focus:outline-none focus:ring-2 focus:ring-blue" />
                    </div>
                    <p className="text-xs text-muted">The fee comes off the total first and goes back to the side that collected the payment (made the card charge).</p>
                  </div>
                )}
              </div>

              {/* Live Calculation */}
              <div className="rounded-xl bg-blue-50 p-4 space-y-1.5">
                <div className="text-xs font-bold text-blue uppercase tracking-wide">Live Calculation</div>
                {jobInvoice ? (
                  <>
                    <div className="flex justify-between text-sm text-ink"><span>Job Total</span><span>{formatCurrency(calcGross)}</span></div>
                    {calcCc > 0 && (
                      <div className="flex justify-between text-sm text-ink">
                        <span>- Card fee ({paymentCollectedBy === 'sender' ? 'sending company' : 'partner'}, paid back)</span><span>-{formatCurrency(calcCc)}</span>
                      </div>
                    )}
                    {calcPartsS > 0 && (
                      <div className="flex justify-between text-sm text-ink">
                        <span>- Parts (sending company, paid back)</span><span>-{formatCurrency(calcPartsS)}</span>
                      </div>
                    )}
                    {calcPartsR > 0 && (
                      <div className="flex justify-between text-sm text-ink">
                        <span>- Parts (partner, paid back)</span><span>-{formatCurrency(calcPartsR)}</span>
                      </div>
                    )}
                    {calcParts > 0 && calcPartsS + calcPartsR === 0 && (
                      <div className="flex justify-between text-sm text-ink">
                        <span>- Parts</span><span>-{formatCurrency(calcParts)}</span>
                      </div>
                    )}
                    <div className="border-t border-blue-200 my-1" />
                    <div className="flex justify-between text-sm font-semibold text-ink"><span>Net</span><span>{formatCurrency(calcNet)}</span></div>
                    {senderPct > 0 && (
                      <div className="flex justify-between text-sm font-semibold text-ink">
                        <span>Your share ({Math.trunc(senderPct)}%)</span><span>{formatCurrency(calcSender)}</span>
                      </div>
                    )}
                    {receiverPct > 0 && (
                      <div className="flex justify-between text-sm font-semibold text-ink">
                        <span>Partner share ({Math.trunc(receiverPct)}%)</span><span>{formatCurrency(calcReceiver)}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-xs text-muted">No invoice found for this job. You can still submit; the office reconciles the split.</div>
                )}
              </div>
            </>
          )}

          {/* David 2026-12-23: close date (no future dates; reports count the job on this day). */}
          <CloseDateField value={closeDate} onChange={setCloseDate} />

          {/* Completion Notes (always) */}
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Completion Notes</label>
            <textarea className="w-full border border-hairline rounded-xl px-4 py-3 text-base min-h-[80px] focus:outline-none focus:ring-2 focus:ring-blue"
              value={completionNotes} onChange={e => setCompletionNotes(e.target.value)}
              placeholder="Describe the work completed..." />
          </div>
        </div>
      </Modal>

      {/* Profit Allocation */}
      <Modal isOpen={showProfitModal} onClose={() => !profitSubmitting && setShowProfitModal(false)} title="Profit Allocation"
        footer={
          <>
            <Button variant="outlined" disabled={profitSubmitting} onClick={() => setShowProfitModal(false)}>Cancel</Button>
            <Button loading={profitSubmitting} disabled={isOverrideConflict} onClick={handleSaveProfitOverride}>Save</Button>
          </>
        }>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-medium text-ink">Override default split</div>
              <div className="text-xs text-muted">For this job only. Doesn't change source or tech defaults.</div>
            </div>
            <Toggle
              checked={profitOverrideEnabled}
              onChange={(e) => setProfitOverrideEnabled(e.target.checked)}
            />
          </div>

          {profitOverrideEnabled && (
            <>
              {[['src', 'Source', profitSourcePct, setProfitSourcePct], ['tech', 'Tech', profitTechPct, setProfitTechPct]].map(([k, label, val, setVal]) => {
                const mode = k === 'src' ? ovr.srcMode : ovr.techMode;
                return (
                  <div key={k}>
                    <div className="flex items-end gap-2">
                      <div className="flex-1">
                        <Input label={`${label} ${mode === 'pct' ? '%' : '$'}`} type="number" value={val}
                          onChange={(e) => setVal(e.target.value)} placeholder={mode === 'pct' ? 'normal rate' : '0.00'} />
                      </div>
                      <div className="flex rounded-xl border border-hairline overflow-hidden mb-0.5">
                        {[['pct', '%'], ['amt', '$']].map(([m, l]) => (
                          <button key={m} type="button" onClick={() => setOvr(o => ({ ...o, [k === 'src' ? 'srcMode' : 'techMode']: m }))}
                            className={`px-3 min-h-[44px] text-sm font-semibold ${mode === m ? 'bg-blue text-white' : 'bg-card text-ink'}`}>{l}</button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
              <p className="text-xs font-semibold text-ink pt-1">Override totals for this job (blank = from the job)</p>
              <div className="grid grid-cols-2 gap-2">
                <Input label="Parts $" type="number" value={ovr.parts} onChange={(e) => setOvr(o => ({ ...o, parts: e.target.value }))} placeholder="from parts list" />
                <Input label="Card fee $" type="number" value={ovr.fees} onChange={(e) => setOvr(o => ({ ...o, fees: e.target.value }))} placeholder="from payments" />
                <Input label="Other fee name" value={ovr.customLabel} onChange={(e) => setOvr(o => ({ ...o, customLabel: e.target.value }))} placeholder="e.g. Permit" />
                <Input label="Other fee $" type="number" value={ovr.custom} onChange={(e) => setOvr(o => ({ ...o, custom: e.target.value }))} placeholder="0.00" />
              </div>
              <p className="text-xs text-muted">Card fees come off first, then parts, then the split. Parts $ and Card fee $ are the amounts used; whoever bought the parts or paid the fee gets it back on top (when more than one side did, each gets back what they reported and the company takes any difference). A fixed tech $ gets commission or hourly pay on top unless the tech's profile turns that off.</p>
              <Button variant="outlined" className="w-full" onClick={() => {
                api.post('/payroll/simulate', { job_id: id, ...overrideBody() })
                  .then(r => setOvrPreview(r.data?.breakdown || null))
                  .catch(e => { setOvrPreview(null); showSnack(e?.response?.data?.error || 'Preview not available', 'error'); });
              }}>Preview the split</Button>
              {ovrPreview && (
                <div className="rounded-xl bg-blue-50 p-3 text-sm text-ink space-y-1">
                  <div className="flex justify-between"><span>Collected</span><span>{formatCurrency(ovrPreview.gross_job_total)}</span></div>
                  <div className="flex justify-between"><span>- Parts</span><span>{formatCurrency(ovrPreview.material_cost)}</span></div>
                  <div className="flex justify-between"><span>- Card fee</span><span>{formatCurrency(ovrPreview.fees)}</span></div>
                  {ovrPreview.custom_fee > 0 && <div className="flex justify-between"><span>- {ovr.customLabel.trim() || 'Other fee'}</span><span>{formatCurrency(ovrPreview.custom_fee)}</span></div>}
                  <div className="flex justify-between font-semibold"><span>Net</span><span>{formatCurrency(ovrPreview.net_profit)}</span></div>
                  {ovrPreview.source_cost !== undefined && <div className="flex justify-between"><span>Source</span><span>{formatCurrency(ovrPreview.source_cost)}{ovrPreview.source_reimbursement ? ` + ${formatCurrency(ovrPreview.source_reimbursement)} back` : ''}</span></div>}
                  <div className="flex justify-between"><span>Tech{ovrPreview.tech_amount_fixed ? ` (fixed ${formatCurrency(ovrPreview.tech_fixed_amount)}${ovrPreview.tech_profit > ovrPreview.tech_fixed_amount ? ' + pay on top' : ''})` : ''}</span><span>{formatCurrency(ovrPreview.tech_profit)}{ovrPreview.tech_reimbursement ? ` + ${formatCurrency(ovrPreview.tech_reimbursement)} back` : ''}</span></div>
                  <div className="flex justify-between font-semibold"><span>Company keeps</span><span>{formatCurrency(ovrPreview.company_profit)}</span></div>
                </div>
              )}
              <div className={'text-xs ' + (isOverrideConflict ? 'text-red-600 font-medium' : 'text-ink')}>
                Sum: Source {profitSourcePct || 0}% + Tech {profitTechPct || 0}% = {overrideSum}%
                {isOverrideConflict && (
                  <span className="block mt-1">Exceeds 100%. Adjust before saving.</span>
                )}
                {!isOverrideConflict && overrideSum > 0 && (
                  <span className="block text-muted mt-1">Company keeps: {100 - overrideSum}%</span>
                )}
              </div>
            </>
          )}
        </div>
      </Modal>

      {jobData && <ScheduleChangeModal isOpen={schedOpen} onClose={() => setSchedOpen(false)}
        initial={{
          date: jobData.scheduled_start ? formatInJobZone(jobData.scheduled_start, jobData, 'yyyy-MM-dd') : '',
          start: jobData.scheduled_start ? formatInJobZone(jobData.scheduled_start, jobData, 'HH:mm') : '',
          end: jobData.scheduled_end && jobData.scheduled_end !== jobData.scheduled_start ? formatInJobZone(jobData.scheduled_end, jobData, 'HH:mm') : '',
        }}
        onSave={async (body) => { await jobsApi.update(id, body); showSnack('Schedule saved', 'success'); refetch(); }} />}
      <ManualCloseModal isOpen={manualClose} onClose={() => setManualClose(false)} jobId={id} closedOn={jobData?.closed_on} onDone={afterManualClose} />

      {/* David 2026-12-23: change the close date of a closed job (needs "Can reopen jobs"). Pay stays
          paid or unpaid; reports move the job to the new day. */}
      <Modal isOpen={closeDateEdit != null} onClose={() => setCloseDateEdit(null)} title="Change close date"
        footer={<>
          <Button variant="outlined" onClick={() => setCloseDateEdit(null)}>Cancel</Button>
          <Button loading={savingCloseDate} onClick={async () => {
            setSavingCloseDate(true);
            try {
              await jobsApi.setCloseDate(id, closeDateEdit);
              showSnack('Close date changed', 'success'); setCloseDateEdit(null); refetch();
            } catch (err) { showSnack(err.response?.data?.error || 'Could not change the close date', 'error'); }
            finally { setSavingCloseDate(false); }
          }}>Save</Button>
        </>}>
        <CloseDateField value={closeDateEdit || ''} onChange={setCloseDateEdit} />
        <p className="text-xs text-muted mt-2">Paid or unpaid stays the same. Reports and pay count the job on the new date.</p>
      </Modal>

      {/* Collect Deposit */}
      <Modal isOpen={depositModal} onClose={() => setDepositModal(false)} title="Collect Payment"
        footer={
          <>
            <Button variant="outlined" onClick={() => setDepositModal(false)}>Cancel</Button>
            <Button loading={mutating} onClick={handleChargePayment}>Charge</Button>
          </>
        }>
        <div className="space-y-3">
          {jobInvoice?.balance_due != null && (
            <p className="text-sm text-ink">Balance due: <strong>{formatCurrency(jobInvoice.balance_due)}</strong></p>
          )}
          <Select label="Payment Method" value={depositForm.method}
            onChange={e => setDepositForm(p => ({ ...p, method: e.target.value }))}
            options={PAY_OPTIONS} />
          <CollectedBy showSource={!!jobData?.job_source_id && canDo('see_job_source')} value={depositForm.collected_by} method={depositForm.method} onChange={v => setDepositForm(f => ({ ...f, collected_by: v }))} />
          <Input label="Amount" type="number" value={depositForm.amount}
            onChange={e => setDepositForm(p => ({ ...p, amount: e.target.value }))}
            placeholder={jobInvoice?.balance_due?.toString() || '0.00'} />
        </div>
      </Modal>

      {/* Lightbox */}
      {lightbox && <Lightbox photos={lightbox.photos} startIndex={lightbox.index} onClose={() => setLightbox(null)} />}

      {/* Archive confirm */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowDeleteConfirm(false)}>
          <div className="bg-card rounded-2xl p-6 max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-ink mb-2">Archive this job?</h3>
            <p className="text-sm text-ink mb-6">
              The job will be moved to deleted jobs and can be retrieved from job search. Estimates and invoices will be kept.
            </p>
            <div className="flex gap-3">
              <Button variant="ghost-muted" onClick={() => setShowDeleteConfirm(false)} className="flex-1">Cancel</Button>
              <Button onClick={handleDeleteJob} variant="danger" className="flex-1">Archive</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
