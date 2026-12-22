import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Pencil, Trash2, CheckCircle } from 'lucide-react';
import { UpBack, UpPlus } from '../components/ui/icons';
import { useGet, useMutation } from '../hooks/useApi';
import api, { invoicesApi, paymentsApi, customersApi, formatDateOnly } from '../lib/api';
import { Card, Badge, Button, LoadingSpinner, Modal, Input, Select } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';
import { useAuth } from '../hooks/useAuth';
import usePaymentMethods, { methodLabel } from '../hooks/usePaymentMethods';
import CollectedBy from '../components/CollectedBy';
import AutoSaveField from '../components/AutoSaveField';
import { format } from 'date-fns';
import SignaturePad from '../components/SignaturePad';
import InvoiceTaxCard from '../components/InvoiceTaxCard';
import { discountPercentOf, discountPercentField } from '../lib/discounts';
import DiscountModal from '../components/DiscountModal';
import PricebookPicker from '../components/PricebookPicker';
import VoiceLinesDialog from '../components/VoiceLinesDialog';
import { speechSupported } from '../components/MicButton';
import { toRows, planVoice, unpricedCheckLine, fillPercentRows } from '../lib/voiceLines';
import { addOnTop } from '../components/MicButton';
import { Mic } from 'lucide-react';   // David 2026-12-13: same dialog as estimates

function formatCurrency(v) {
  return '$' + Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// David's 103e: how the money was given back (a record only; nothing is sent to a processor).
const REFUND_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'check', label: 'Check' },
  { value: 'zelle', label: 'Zelle' },
  { value: 'card', label: 'Card (outside processor)' },
  { value: 'scanpay', label: 'ScanPay (refunded in ScanPay)' },
  { value: 'other', label: 'Other' },
];
const refundMethodLabel = (m) => (REFUND_METHODS.find(o => o.value === m)?.label || m || '').replace(/ \(.*\)$/, '');

function formatDate(d) {
  if (!d) return '';
  try { return format(new Date(d), 'MMM d, yyyy'); } catch { return d; }
}

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'check', label: 'Check' },
  { value: 'credit_card', label: 'Credit Card' },
  { value: 'ach', label: 'ACH / Bank Transfer' },
  // QA#65: same list as Android and the server (zelle / venmo / cashapp separate).
  { value: 'zelle', label: 'Zelle' },
  { value: 'venmo', label: 'Venmo' },
  { value: 'cashapp', label: 'Cash App' },
  { value: 'other', label: 'Other' },
];

export default function InvoiceDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const { can, canDo } = useAuth();
  const { methods: PAY_METHODS_ALL, options: PAY_OPTIONS, cardReady } = usePaymentMethods();   // David's 91 + own card account
  const { data, loading, refetch } = useGet(`/invoices/${id}`);
  const { mutate, loading: acting } = useMutation();
  const [paymentModal, setPaymentModal] = useState(false);
  const [paymentForm, setPaymentForm] = useState({ amount: '', method: 'cash', notes: '' });
  const [refundForm, setRefundForm] = useState(null);   // David's 103e: { amount, method, date, note }
  const [overpayWarn, setOverpayWarn] = useState(null);   // P2.27 #3 overpayment confirm
  const [stopModal, setStopModal] = useState(false);
  const [resumeModal, setResumeModal] = useState(false);
  const [showSignature, setShowSignature] = useState(false);
  // David's 103c: delete the whole invoice, only while unpaid (server enforces it too).
  const [showDeleteInvoice, setShowDeleteInvoice] = useState(false);
  const [deletingInvoice, setDeletingInvoice] = useState(false);
  const [savingSig, setSavingSig] = useState(false);
  const [editItems, setEditItems] = useState(null); // P2.40: null = view; array = inline-editing line items
  const [savingItems, setSavingItems] = useState(false);
  const [scanpayLoading, setScanpayLoading] = useState(false);
  const [scanpayQr, setScanpayQr] = useState(null);
  const [scanpayLink, setScanpayLink] = useState(null);
  // P2.41 #4: pre-send picker for "Send Payment Link" (recipient + channel), like the send flow.
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkEmail, setLinkEmail] = useState('');
  const [linkPhone, setLinkPhone] = useState('');
  const [linkSendEmail, setLinkSendEmail] = useState(false);
  const [linkSendSms, setLinkSendSms] = useState(true);
  const [showSendModal, setShowSendModal] = useState(false);
  const [sendEmails, setSendEmails] = useState([]);
  const [sendPhones, setSendPhones] = useState([]);
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [saveContactsToProfile, setSaveContactsToProfile] = useState(true);
  const [sending, setSending] = useState(false);

  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [receiptEmails, setReceiptEmails] = useState([]);
  const [receiptPhones, setReceiptPhones] = useState([]);
  const [receiptNewEmail, setReceiptNewEmail] = useState('');
  const [receiptNewPhone, setReceiptNewPhone] = useState('');
  const [receiptSendEmail, setReceiptSendEmail] = useState(true);
  const [receiptSendSms, setReceiptSendSms] = useState(true);
  const [receiptSaveToProfile, setReceiptSaveToProfile] = useState(true);
  const [receiptSendReview, setReceiptSendReview] = useState(false);
  const [receiptSubmitting, setReceiptSubmitting] = useState(false);

  // Track which recipients were already on the customer profile when each
  // modal was opened. Newly-added recipients (not in these sets) are
  // persisted to the profile only after a successful send, when the
  // save-to-profile toggle is still on at that moment.
  const originalSendEmailsRef = useRef(new Set());
  const originalSendPhonesRef = useRef(new Set());
  const originalReceiptEmailsRef = useRef(new Set());
  const originalReceiptPhonesRef = useRef(new Set());

  const location = useLocation();
  const invoice = data?.invoice || data;
  const scanpayAmount = Number(invoice?.balance_due ?? (Number(invoice?.total || 0) - Number(invoice?.amount_paid || 0)));

  // Poll ScanPay status while a QR/link dialog is open (mirror Android: QR 3s, Link 5s).
  useEffect(() => {
    if (!scanpayQr && !scanpayLink) return;
    const intervalMs = scanpayQr ? 3000 : 5000;
    const timer = setInterval(async () => {
      try {
        const res = await paymentsApi.scanpayStatus(id);
        if (res.data?.status === 'paid') {
          clearInterval(timer);
          setScanpayQr(null);
          setScanpayLink(null);
          showSnack('Payment received!', 'success');
          refetch();
        }
      } catch { /* keep polling */ }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [scanpayQr, scanpayLink, id]); // eslint-disable-line

  async function handlePayment(confirmOverpayment = false) {
    try {
      await mutate('post', `/invoices/${id}/payment`, {
        amount: Number(paymentForm.amount),
        method: paymentForm.method,
        notes: paymentForm.notes,
        ...(paymentForm.collected_by ? { collected_by: paymentForm.collected_by } : {}),
        ...(confirmOverpayment ? { confirm_overpayment: true } : {}),
      });
      showSnack('Payment recorded', 'success');
      setPaymentModal(false);
      setOverpayWarn(null);
      refetch();
    } catch (err) {
      // P2.27 #3: backend returns 409 when the payment exceeds the balance — confirm, then resend.
      if (err?.response?.status === 409 && err.response.data?.error === 'overpayment') {
        setOverpayWarn(err.response.data.warning || 'This payment exceeds the remaining balance. Record it anyway?');
        return;
      }
      showSnack('Failed to record payment', 'error');
    }
  }

  // David's 103e: Record refund (cash, check, Zelle, outside card processor, ScanPay done in ScanPay).
  async function handleRefund() {
    try {
      await mutate('post', `/invoices/${id}/refund`, {
        amount: Number(refundForm.amount),
        method: refundForm.method,
        refunded_at: refundForm.date ? new Date(`${refundForm.date}T12:00:00`).toISOString() : undefined,
        note: refundForm.note || undefined,
      });
      showSnack('Refund recorded', 'success');
      setRefundForm(null);
      refetch();
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to record refund', 'error');
    }
  }

  async function handleCaptureSignature(base64) {
    setSavingSig(true);
    try {
      await invoicesApi.captureSignature(id, base64);
      setShowSignature(false);
      showSnack('Signature captured!', 'success');
      refetch();
    } catch (err) {
      showSnack(err.response?.data?.error || 'Failed to save signature', 'error');
    } finally {
      setSavingSig(false);
    }
  }

  // ── P2.40: inline line-item editing (remove + price edit), mirrors the estimate builder ──
  function startEditItems() { setEditItems(fillPercentRows(editRowsFromInvoice())); }   // David's 103: % discounts current from the start
  function editRowsFromInvoice() {
    return ((invoice.line_items || invoice.items || []).map((it) => ({
      name: it.name || '',
      description: it.description || '',
      quantity: it.qty ?? it.quantity ?? 1,
      unit_price: it.unit_price ?? it.price ?? 0,
      item_type: it.item_type || 'service',
      // David's 103: a percentage discount keeps its percent and follows the lines while editing.
      ...(discountPercentOf(it) != null ? { _pct: discountPercentOf(it) } : {}),
      // QA#30: keep the fields the edit form doesn't show, so a save doesn't wipe them
      // (tax_rate reset to 0 dropped the tax). Same set Android's EditItem sends.
      taxable: it.taxable ?? false,
      tax_rate: it.tax_rate ?? 0,
      image_url: it.image_url ?? null,
      pricebook_id: it.pricebook_id ?? null,
      price_overridden: it.price_overridden ?? false,
      sku: it.sku ?? null,
      ...(typeof it.tax_override === 'boolean' ? { tax_override: it.tax_override } : {}),   // QA#149
      discount_pct: it.discount_pct ?? 0,
      unit: it.unit ?? 'ea',
    })));
  }

  // Voice to invoice (David 2026-12-14): the spoken draft goes into the item editor (nothing is
  // saved until Save changes). Notes and the tax on/off are applied after the save succeeds.
  // A discount still needing an amount is added as a "Check this" row with an empty price.
  const [showVoice, setShowVoice] = useState(false);
  const [voicePending, setVoicePending] = useState(null);
  const [taxRequest, setTaxRequest] = useState(null);
  function applyVoice(res) {
    setShowVoice(false);
    const base = editItems ?? editRowsFromInvoice();
    const rows = toRows(res.lines).map(r => ({ ...r, _new: true }));
    const { goods, discounts, ask } = planVoice(base.filter(it => it.item_type !== 'discount'), rows);
    const askRows = ask.map(a => ({ name: a.percent != null ? `${a.name} (${a.percent}%)` : a.name, description: '', quantity: 1, unit_price: '',
      item_type: 'discount', taxable: false, tax_rate: 0, _check: true, _new: true, ...(a.percent != null ? { _pct: a.percent } : {}) }));
    setItems([...base, ...goods, ...discounts, ...askRows]);
    if (res.notes || res.tax === 'on' || res.tax === 'off') setVoicePending({ notes: res.notes || null, tax: res.tax });
    const toCheck = goods.filter(r => r._check).length + askRows.length;
    const added = goods.length + discounts.length + askRows.length;
    showSnack(toCheck ? `${added} lines added. ${toCheck} need a price (marked Check this). Save changes when ready.` : `${added} lines added. Save changes when ready.`, 'info');
  }
  // Every edit re-works a spoken percent discount (fillPercentRows), so it converts once priced.
  const setItems = (next) => setEditItems((prev) => fillPercentRows(typeof next === 'function' ? next(prev) : next));
  const updateEditItem = (idx, field, val) =>
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: val } : it)));
  const removeEditItem = (idx) => setItems((prev) => prev.filter((_, i) => i !== idx));
  const addEditItem = () =>
    setEditItems((prev) => [...prev, { name: '', description: '', quantity: 1, unit_price: '', item_type: 'labor', _new: true }]);

  async function saveEditItems() {
    const needsPrice = unpricedCheckLine(editItems);
    if (needsPrice) { showSnack(`Add a price for "${needsPrice.name}" before saving`, 'error'); return; }
    return putItems(editItems || []);
  }

  // David 2026-12-13: Add Discount / remove discount on an invoice, exactly like Android. Same PUT
  // as editing items, so the server's rules apply (paid/void refused, never below money collected,
  // a signed invoice is re-signed).
  const [showDiscount, setShowDiscount] = useState(false);
  // QA#149: "Add Item" opens the price book picker like Android; the picks are added to the invoice
  // through the same PUT (Android InvoiceViewModel.addLineItems: appended, existing lines kept).
  const [showPicker, setShowPicker] = useState(false);
  async function addPicked(entries) {
    setShowPicker(false);
    const added = (entries || []).map(({ item, qty, price, taxOverride }) => {
      const p = price ?? Number(item.unit_price ?? item.price ?? 0);
      return { name: item.name, description: item.description || null, quantity: qty, unit_price: p,
        item_type: item.item_type || 'labor', taxable: !!item.taxable, tax_rate: 0, image_url: item.image_url || null,
        pricebook_id: item.id || null, price_overridden: price != null, sku: item.sku || null, discount_pct: 0,
        ...(typeof taxOverride === 'boolean' ? { tax_override: taxOverride } : {}) };
    });
    if (added.length) await putItems([...currentItems(), ...added], added.length > 1 ? 'Items added' : 'Item added');
  }
  const currentItems = () => (invoice?.line_items || invoice?.items || []);
  async function addDiscount(item) {
    setShowDiscount(false);
    await putItems([...currentItems(), item], 'Discount added');
  }
  async function removeDiscount(item) {
    await putItems(currentItems().filter((it) => it !== item), 'Discount removed');
  }

  async function putItems(list, okMsg = 'Invoice updated') {
    const cleaned = (list || [])
      .filter((it) => (it.name || '').trim())
      .map((it) => ({
        name: it.name.trim(),
        description: it.description || null,
        quantity: Number(it.quantity ?? it.qty) || 1,
        unit_price: Number(it.unit_price ?? it.price) || 0,
        item_type: it.item_type || 'service',
        taxable: it.taxable ?? false,
        tax_rate: Number(it.tax_rate) || 0,
        image_url: it.image_url ?? null,
        pricebook_id: it.pricebook_id ?? null,
        price_overridden: it.price_overridden ?? false,
        sku: it.sku ?? null,
        ...(typeof it.tax_override === 'boolean' ? { tax_override: it.tax_override } : {}),   // QA#149
        discount_pct: Number(it.discount_pct) || 0,
        ...discountPercentField(it),
        unit: it.unit ?? 'ea',
        total: (Number(it.quantity ?? it.qty) || 1) * (Number(it.unit_price ?? it.price) || 0),
      }));
    if (!cleaned.length) { showSnack('An invoice needs at least one line item', 'error'); return; }
    setSavingItems(true);
    try {
      const res = await invoicesApi.update(id, { line_items: cleaned });
      setEditItems(null);
      if (voicePending) {
        const vp = voicePending; setVoicePending(null);
        if (vp.notes) { try { await api.patch(`/invoices/${id}/notes`, { notes: addOnTop(invoice.notes || '', vp.notes) }); } catch { showSnack('Could not add the spoken notes', 'error'); } }
        if (vp.tax === 'on' || vp.tax === 'off') setTaxRequest({ action: vp.tax, n: Date.now() });
      }
      if (res.data?.requires_resign) {
        // Editing a signed invoice invalidated the signature — prompt to re-capture (per the record).
        showSnack('Items changed — the prior signature was cleared. Please re-capture the signature.', 'info');
        setShowSignature(true);
      } else {
        showSnack(okMsg, 'success');
      }
      refetch();
    } catch (err) {
      // P2.40 money guard: backend 400 requires_refund when lowering the total below money collected.
      if (err?.response?.status === 400 && err.response.data?.requires_refund) {
        showSnack(err.response.data.error, 'error');
      } else {
        showSnack(err?.response?.data?.error || 'Failed to update invoice', 'error');
      }
    } finally {
      setSavingItems(false);
    }
  }

  async function handleScanpayQr() {
    setScanpayLoading(true);
    try {
      const res = await paymentsApi.scanpayQr(id, scanpayAmount);
      setScanpayQr(res.data); // { qr_data_url, payment_url, order_id }
    } catch (err) {
      showSnack(err.response?.data?.error || 'Failed to generate QR', 'error');
    } finally {
      setScanpayLoading(false);
    }
  }

  // P2.41 #4: open the pre-send picker instead of firing the send immediately.
  function openLinkModal() {
    const email = invoice.cust_email || invoice.customer_email || '';
    const phone = invoice.cust_phone || invoice.customer_phone || '';
    setLinkEmail(email);
    setLinkPhone(phone);
    setLinkSendEmail(!!email);
    setLinkSendSms(!!phone);
    setShowLinkModal(true);
  }

  async function handleScanpayLink() {
    if (!linkSendEmail && !linkSendSms) { showSnack('Choose email or SMS to send the link', 'error'); return; }
    if (linkSendEmail && !linkEmail.trim()) { showSnack('Enter an email address', 'error'); return; }
    if (linkSendSms && !linkPhone.trim()) { showSnack('Enter a phone number', 'error'); return; }
    const method = linkSendEmail && linkSendSms ? 'both' : linkSendEmail ? 'email' : 'sms';
    setScanpayLoading(true);
    try {
      const res = await paymentsApi.scanpayLink(id, scanpayAmount, {
        method,
        customer_phone: linkSendSms ? linkPhone.trim() : undefined,
        customer_email: linkSendEmail ? linkEmail.trim() : undefined,
      });
      setShowLinkModal(false);
      setScanpayLink(res.data); // { payment_url, sms_sent, email_sent, ... }
    } catch (err) {
      showSnack(err.response?.data?.error || 'Failed to create link', 'error');
    } finally {
      setScanpayLoading(false);
    }
  }

  function copyLink(url) {
    try {
      navigator.clipboard.writeText(url);
      showSnack('Link copied', 'success');
    } catch {
      showSnack('Copy failed', 'error');
    }
  }

  async function handleStopReminders() {
    try {
      await mutate('patch', `/invoices/${id}/stop-followup`);
      showSnack('Reminders stopped', 'success');
      setStopModal(false);
      refetch();
    } catch {
      showSnack('Failed to stop reminders', 'error');
    }
  }

  async function handleResumeReminders() {
    try {
      await mutate('patch', `/invoices/${id}/reset-followup`);
      showSnack('Reminders resumed', 'success');
      setResumeModal(false);
      refetch();
    } catch {
      showSnack('Failed to resume reminders', 'error');
    }
  }

  async function openReceiptModal() {
    if (!invoice?.customer_id) { showSnack('No customer on invoice', 'error'); return; }
    try {
      const res = await customersApi.get(invoice.customer_id);
      const customer = res.data?.customer || res.data;
      const primaryEmail = customer?.email;
      const primaryPhone = customer?.phone;
      const extraEmails = (customer?.emails || []).filter(e => e && e !== primaryEmail);
      const extraPhones = (customer?.phones || []).filter(p => p && p !== primaryPhone);
      const emails = [
        ...(primaryEmail ? [{ value: primaryEmail, checked: true }] : []),
        ...extraEmails.map(e => ({ value: e, checked: true })),
      ];
      const phones = [
        ...(primaryPhone ? [{ value: primaryPhone, checked: true }] : []),
        ...extraPhones.map(p => ({ value: p, checked: true })),
      ];
      setReceiptEmails(emails);
      setReceiptPhones(phones);
      originalReceiptEmailsRef.current = new Set(emails.map(e => e.value));
      originalReceiptPhonesRef.current = new Set(phones.map(p => p.value));
      setReceiptNewEmail('');
      setReceiptNewPhone('');
      setReceiptSendEmail(true);
      setReceiptSendSms(true);
      setReceiptSaveToProfile(true);
      setReceiptSendReview(false);
      setShowReceiptModal(true);
    } catch {
      showSnack('Failed to load customer contacts', 'error');
    }
  }

  async function handleSendReceipt() {
    const emails = receiptEmails.filter(e => e.checked).map(e => e.value);
    const phones = receiptPhones.filter(p => p.checked).map(p => p.value);
    if (emails.length === 0 && phones.length === 0) {
      showSnack('Pick at least one recipient', 'error');
      return;
    }
    setReceiptSubmitting(true);
    try {
      await invoicesApi.sendReceipt(id, {
        emails,
        phones,
        send_email: receiptSendEmail && emails.length > 0,
        send_sms: receiptSendSms && phones.length > 0,
        send_review_request: receiptSendReview,
      });
      showSnack('Receipt sent', 'success');
      setShowReceiptModal(false);
      refetch();

      // Persist newly-added recipients to the customer profile, only when
      // the toggle is still on at Send-click. Failures aggregate into a
      // single non-blocking snackbar; the send already succeeded.
      if (receiptSaveToProfile && invoice?.customer_id) {
        const newEmails = receiptEmails
          .filter(e => e.checked && !originalReceiptEmailsRef.current.has(e.value))
          .map(e => e.value);
        const newPhones = receiptPhones
          .filter(p => p.checked && !originalReceiptPhonesRef.current.has(p.value))
          .map(p => p.value);
        const failures = [];
        for (const email of newEmails) {
          try {
            await api.post(`/customers/${invoice.customer_id}/contacts`, { type: 'email', value: email });
          } catch {
            failures.push(`email ${email}`);
          }
        }
        for (const phone of newPhones) {
          try {
            await api.post(`/customers/${invoice.customer_id}/contacts`, { type: 'phone', value: phone });
          } catch {
            failures.push(`phone ${phone}`);
          }
        }
        if (failures.length > 0) {
          showSnack(
            `Sent, but failed to save ${failures.length} contact${failures.length > 1 ? 's' : ''} to profile`,
            'error'
          );
        }
      }
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to send receipt', 'error');
    } finally {
      setReceiptSubmitting(false);
    }
  }

  function handleAddReceiptEmail() {
    const v = receiptNewEmail.trim();
    if (!v) return;
    setReceiptEmails(prev => [...prev, { value: v, checked: true }]);
    setReceiptNewEmail('');
  }

  function handleAddReceiptPhone() {
    const v = receiptNewPhone.trim();
    if (!v) return;
    setReceiptPhones(prev => [...prev, { value: v, checked: true }]);
    setReceiptNewPhone('');
  }

  useEffect(() => {
    if (location.state?.openReceipt && invoice?.customer_id && !showReceiptModal) {
      openReceiptModal();
      navigate(location.pathname, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoice?.customer_id]);

  // Voice on New Invoice: a spoken "add tax" / "no tax" runs here once the saved invoice is loaded.
  useEffect(() => {
    const vt = location.state?.voiceTax;
    if ((vt === 'on' || vt === 'off') && invoice?.id) {
      setTaxRequest({ action: vt, n: Date.now() });
      navigate(location.pathname, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoice?.id]);

  async function openSendModal() {
    if (!invoice?.customer_id) { showSnack('No customer on invoice', 'error'); return; }
    try {
      const res = await customersApi.get(invoice.customer_id);
      const customer = res.data?.customer || res.data;
      const primaryEmail = customer?.email;
      const primaryPhone = customer?.phone;
      const extraEmails = (customer?.emails || []).filter(e => e && e !== primaryEmail);
      const extraPhones = (customer?.phones || []).filter(p => p && p !== primaryPhone);
      const emails = [
        ...(primaryEmail ? [{ value: primaryEmail, checked: true }] : []),
        ...extraEmails.map(e => ({ value: e, checked: true })),
      ];
      const phones = [
        ...(primaryPhone ? [{ value: primaryPhone, checked: true }] : []),
        ...extraPhones.map(p => ({ value: p, checked: true })),
      ];
      setSendEmails(emails);
      setSendPhones(phones);
      originalSendEmailsRef.current = new Set(emails.map(e => e.value));
      originalSendPhonesRef.current = new Set(phones.map(p => p.value));
      setNewEmail('');
      setNewPhone('');
      setShowSendModal(true);
    } catch {
      showSnack('Failed to load customer contacts', 'error');
    }
  }

  async function handleSendConfirm() {
    const emails = sendEmails.filter(e => e.checked).map(e => e.value);
    const phones = sendPhones.filter(p => p.checked).map(p => p.value);
    if (emails.length === 0 && phones.length === 0) {
      showSnack('Pick at least one recipient', 'error');
      return;
    }
    setSending(true);
    try {
      await invoicesApi.send(id, {
        emails,
        phones,
        send_email: emails.length > 0,
        send_sms: phones.length > 0,
      });
      showSnack('Invoice sent', 'success');
      setShowSendModal(false);
      refetch();

      // Persist newly-added recipients to the customer profile, only when
      // the toggle is still on at Send-click. Failures aggregate into a
      // single non-blocking snackbar; the send already succeeded.
      if (saveContactsToProfile && invoice?.customer_id) {
        const newEmails = sendEmails
          .filter(e => e.checked && !originalSendEmailsRef.current.has(e.value))
          .map(e => e.value);
        const newPhones = sendPhones
          .filter(p => p.checked && !originalSendPhonesRef.current.has(p.value))
          .map(p => p.value);
        const failures = [];
        for (const email of newEmails) {
          try {
            await api.post(`/customers/${invoice.customer_id}/contacts`, { type: 'email', value: email });
          } catch {
            failures.push(`email ${email}`);
          }
        }
        for (const phone of newPhones) {
          try {
            await api.post(`/customers/${invoice.customer_id}/contacts`, { type: 'phone', value: phone });
          } catch {
            failures.push(`phone ${phone}`);
          }
        }
        if (failures.length > 0) {
          showSnack(
            `Sent, but failed to save ${failures.length} contact${failures.length > 1 ? 's' : ''} to profile`,
            'error'
          );
        }
      }
    } catch (err) {
      showSnack(err?.response?.data?.error || 'Failed to send invoice', 'error');
    } finally {
      setSending(false);
    }
  }

  function handleAddSendEmail() {
    const v = newEmail.trim();
    if (!v) return;
    setSendEmails(prev => [...prev, { value: v, checked: true }]);
    setNewEmail('');
  }

  function handleAddSendPhone() {
    const v = newPhone.trim();
    if (!v) return;
    setSendPhones(prev => [...prev, { value: v, checked: true }]);
    setNewPhone('');
  }

  if (loading && !data) return <LoadingSpinner fullPage />;   // reloads after a notes save keep the screen (81)
  if (!invoice) return <div className="p-4 text-muted">Invoice not found.</div>;

  const lineItems = invoice.line_items || invoice.items || [];
  const payments = invoice.payments || [];
  const refunds = invoice.refunds || [];
  const paidNet = Number(invoice.amount_paid) || 0;
  const creditDue = Math.max(0, Math.round((paidNet - (Number(invoice.total) || 0)) * 100) / 100);
  const isPaid = invoice.status === 'paid';
  const isPartiallyPaid = invoice.status === 'partial' || invoice.status === 'partially_paid';
  const hasFollowup = invoice.followup_count != null;

  return (
    <div className="p-4 max-w-3xl mx-auto">
      <div className="flex items-center gap-3 mb-4">
        <button onClick={() => navigate(-1)} className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
          <UpBack size={20} />
        </button>
        <div className="flex-1">
          <h1 className="font-bold text-ink text-lg">
            {`Invoice ${invoice.invoice_number || invoice.id?.slice(0,8)}`}
          </h1>
          {(invoice.cust_first || invoice.cust_last) && (
            <p className="text-sm text-muted">
              {[invoice.cust_first, invoice.cust_last].filter(Boolean).join(' ')}
            </p>
          )}
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            <Badge status={invoice.status} label={invoice.status} />
          </div>
        </div>
      </div>

      {/* Customer */}
      {(invoice.cust_first || invoice.cust_last || invoice.cust_phone || invoice.cust_email || invoice.cust_address) && (
        <Card className="mb-4">
          <p className="text-xs text-blue uppercase font-semibold tracking-wider mb-2">Bill To</p>
          <div className="space-y-1">
            <p className="font-semibold text-ink text-base">
              {[invoice.cust_first, invoice.cust_last].filter(Boolean).join(' ') || '-'}
            </p>
            {invoice.cust_phone && (
              <a
                href={`tel:${invoice.cust_phone}`}
                className="block text-sm text-blue hover:underline"
              >
                📞 {invoice.cust_phone}
              </a>
            )}
            {invoice.cust_email && (
              <a
                href={`mailto:${invoice.cust_email}`}
                className="block text-sm text-blue hover:underline truncate"
              >
                ✉️ {invoice.cust_email}
              </a>
            )}
            {(invoice.cust_address || invoice.cust_city) && (
              <p className="text-sm text-ink">
                📍 {[invoice.cust_address, invoice.cust_city, invoice.cust_state, invoice.cust_zip]
                      .filter(Boolean)
                      .join(', ')}
              </p>
            )}
          </div>
        </Card>
      )}

      <PricebookPicker isOpen={showPicker} type={null} onClose={() => setShowPicker(false)} onDone={addPicked}
        ruleTaxable={(it) => (it.item_type === 'material' || it.item_type === 'part') ? true : invoice?.tax_labor === true} />

      {showDiscount && (
        <DiscountModal
          base={lineItems.filter((it) => it.item_type !== 'discount')
            .reduce((s, it) => s + Number(it.quantity ?? it.qty ?? 1) * Number(it.unit_price ?? it.price ?? 0), 0)}
          onClose={() => setShowDiscount(false)}
          onAdd={addDiscount} />
      )}

      {/* Line Items */}
      <Card className="mb-4">
        {/* Wraps at 375px: Speak + Edit items + Add Item made the page wider than a phone. */}
        <div className="flex flex-wrap items-center justify-between gap-y-2 mb-3">
          <p className="text-xs text-muted uppercase font-medium whitespace-nowrap">Line Items</p>
          <div className="flex flex-wrap justify-end gap-1">
          {speechSupported && !isPaid && invoice.status !== 'void' && can('estimates_invoices', 'edit_self') && (
            <Button variant="ghost" className="whitespace-nowrap" onClick={() => setShowVoice(true)} aria-label="Speak items"><Mic size={14} /> Speak</Button>
          )}
          {editItems === null && !isPaid && invoice.status !== 'void' && can('estimates_invoices', 'edit_self') && (
            <Button
              variant="ghost"
              className="whitespace-nowrap"
              onClick={startEditItems}
            >
              <Pencil size={14} /> Edit items
            </Button>
          )}
          {editItems === null && !isPaid && invoice.status !== 'void' && can('estimates_invoices', 'edit_self') && (
            <Button variant="ghost" className="whitespace-nowrap" onClick={() => setShowPicker(true)} disabled={savingItems}>
              <UpPlus size={14} /> Add Item
            </Button>
          )}
          </div>
        </div>

        {editItems === null ? (
          <>
            {lineItems.filter((item) => item.item_type !== 'discount').map((item, i) => {
              const qty = Number(item.qty || item.quantity || 1);
              const price = Number(item.unit_price || item.price || 0);
              const itemTotal = Number(item.total || qty * price);
              const isDiscount = item.item_type === 'discount';
              return (
                <div key={i} className="flex items-start justify-between gap-3 py-2 border-b border-hairline last:border-0">
                  {item.image_url && (
                    <img src={item.image_url} alt="" className="w-12 h-12 rounded-lg object-cover flex-shrink-0 border border-hairline" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-ink">
                      {item.name}
                      {isDiscount && (
                        <span className="ml-2 text-[10px] font-semibold text-red-500 bg-red-50 px-1.5 py-0.5 rounded">DISCOUNT</span>
                      )}
                    </p>
                    {item.description && (
                      <p className="text-xs text-muted mt-0.5">{item.description}</p>
                    )}
                    <p className="text-xs text-muted mt-0.5">
                      {item.sku && <span className="mr-2">SKU: {item.sku}</span>}
                      {qty} × {formatCurrency(price)}
                    </p>
                  </div>
                  <p className={`font-semibold text-sm ${isDiscount ? 'text-red-500' : 'text-ink'}`}>
                    {isDiscount ? '-' : ''}{formatCurrency(itemTotal)}
                  </p>
                </div>
              );
            })}
            {/* David 2026-12-13: Discounts exactly like Android (estimate builder): Add Discount
                (Fixed $ / Percentage %) and "name, -$X" rows with remove, while the invoice can change. */}
            {(() => {
              const discs = lineItems.filter((item) => item.item_type === 'discount');
              const canDiscount = !isPaid && invoice.status !== 'void' && can('estimates_invoices', 'edit_self');
              if (!discs.length && !canDiscount) return null;
              return (
                <div className="mt-3 pt-3 border-t border-hairline">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-xs text-muted uppercase font-medium">Discounts</p>
                    {canDiscount && <Button variant="outlined" onClick={() => setShowDiscount(true)} disabled={savingItems}>Add Discount</Button>}
                  </div>
                  {discs.map((d, k) => (
                    <div key={k} className="flex items-center gap-2 py-1">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-ink truncate">{d.name || 'Discount'}</p>
                        <p className="text-sm text-orange-600">-{formatCurrency(Number(d.quantity ?? d.qty ?? 1) * Number(d.unit_price ?? d.price ?? 0))}</p>
                      </div>
                      {canDiscount && (
                        <button type="button" aria-label="Remove discount" onClick={() => removeDiscount(d)} disabled={savingItems}
                          className="p-2 text-muted hover:text-ink rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center">✕</button>
                      )}
                    </div>
                  ))}
                </div>
              );
            })()}
            {/* Summary, same rows as Android: Subtotal (before discounts), Potential Savings, Tax,
                Grand Total, then deposit / paid / balance due. */}
            {(() => {
              const discTotal = lineItems.filter((it) => it.item_type === 'discount')
                .reduce((s, it) => s + Number(it.quantity ?? it.qty ?? 1) * Number(it.unit_price ?? it.price ?? 0), 0);
              const gross = Number(invoice.subtotal || 0) + discTotal;
              return (<>
                <div className="mt-3 pt-3 border-t border-hairline space-y-1 text-sm">
                  <div className="flex justify-between"><span>Subtotal</span><span>{formatCurrency(gross)}</span></div>
                  {discTotal > 0 && <div className="flex justify-between text-orange-600"><span>Potential Savings</span><span>-{formatCurrency(discTotal)}</span></div>}
                  <div className="flex justify-between"><span>{invoice.tax_enabled && invoice.tax_area_name ? `Tax, ${invoice.tax_area_name} ${Number(invoice.tax_rate)}%` : 'Tax'}</span><span>{formatCurrency(invoice.tax_total)}</span></div>
                </div>
                <div className="mt-2 pt-2 border-t border-hairline flex justify-between">
                  <p className="font-bold">Grand Total</p>
                  <p className="font-bold text-xl text-blue">{formatCurrency(invoice.total)}</p>
                </div>
              </>);
            })()}
            {(() => {
              const paid = Number(invoice.amount_paid) || 0;
              const dep = Number(invoice.deposit_paid) || 0;
              const extra = paid - dep;
              const bal = Number(invoice.balance_due ?? (Number(invoice.total || 0) - paid));
              return (
                <div className="mt-1 space-y-1 text-sm">
                  {dep > 0 && (
                    <div className="flex justify-between text-green-700">
                      <span>Deposit paid{invoice.deposit_paid_at ? ` (${String(invoice.deposit_paid_at).slice(0, 10)})` : ''}</span>
                      <span className="font-semibold">-{formatCurrency(dep)}</span>
                    </div>
                  )}
                  {dep > 0 ? (extra > 0.01 && (
                    <div className="flex justify-between text-green-700"><span>Paid</span><span>{formatCurrency(extra)}</span></div>
                  )) : (paid > 0 && (
                    <div className="flex justify-between text-green-700"><span>Paid</span><span>{formatCurrency(paid)}</span></div>
                  ))}
                  <div className="flex justify-between font-bold">
                    <span>Balance Due</span>
                    <span className={bal > 0 ? 'text-red-600' : 'text-green-700'}>{formatCurrency(bal)}</span>
                  </div>
                  {/* David's Q3: payments over the total (items replaced after a deposit) = credit owed back. */}
                  {Number(invoice?.amount_paid || 0) - Number(invoice?.total || 0) > 0.009 && (
                    <div className="flex justify-between font-bold text-orange-600">
                      <span>Customer credit, refund due</span>
                      <span>{formatCurrency(Number(invoice.amount_paid) - Number(invoice.total))}</span>
                    </div>
                  )}
                </div>
              );
            })()}
          </>
        ) : (
          <>
            {editItems.map((it, idx) => (
              <div key={idx} className="flex items-center gap-2 py-2 border-b border-hairline last:border-0">
                <div className="flex-1 min-w-0 space-y-1">
                  <input
                    value={it.name}
                    onChange={(e) => updateEditItem(idx, 'name', e.target.value)}
                    placeholder="Item name"
                    className="w-full px-2 py-2 border border-hairline rounded-lg text-sm min-h-[44px]"
                  />
                  {/* QA#149 (David 2026-12-16): description editable in place and SKU shown (not on discounts). */}
                  {it.item_type !== 'discount' && (
                    <>
                      <textarea
                        value={it.description || ''}
                        onChange={(e) => updateEditItem(idx, 'description', e.target.value)}
                        placeholder="Description"
                        aria-label="Description"
                        rows={2}
                        className="w-full px-2 py-2 border border-hairline rounded-lg text-base md:text-sm min-h-[44px] resize-y"
                      />
                      {it.sku && <p className="text-xs text-muted">SKU: {it.sku}</p>}
                    </>
                  )}
                  {it._check && <span className="inline-block text-xs font-semibold text-orange-700 bg-orange-100 rounded-full px-2 py-0.5">Check this</span>}
                  {it.item_type === 'discount' && it._new && <span className="inline-block ml-1 text-[10px] font-semibold text-red-500 bg-red-50 px-1.5 py-0.5 rounded">DISCOUNT</span>}
                  <div className="flex items-center gap-2">
                    <label className="text-[10px] text-muted uppercase">Qty</label>
                    <input
                      type="number" min="0" step="1" value={it.quantity}
                      onChange={(e) => updateEditItem(idx, 'quantity', e.target.value)}
                      className="w-16 px-2 py-1.5 border border-hairline rounded-lg text-sm"
                    />
                    <label className="text-[10px] text-muted uppercase ml-1">Price</label>
                    <input
                      type="number" min="0" step="0.01" placeholder="0.00" value={it.unit_price}
                      onChange={(e) => { const v = e.target.value; setItems((prev) => prev.map((x, i) => { if (i !== idx) return x; const { _pct, ...rest } = x; return { ...(v === '' ? x : { ...rest, discount_percent: null }), unit_price: v, _check: v === '' ? x._check : false }; })); }}
                      className="w-24 px-2 py-1.5 border border-hairline rounded-lg text-sm"
                    />
                    <span className="ml-auto text-sm font-semibold text-ink">
                      {formatCurrency((Number(it.quantity) || 1) * (Number(it.unit_price) || 0))}
                    </span>
                  </div>
                  {/* David 2026-12-14: an added line says if it is labor or a part, so tax follows the area rule
                      (parts always taxed, labor only when the area taxes labor). Before, every added line was labor. */}
                  {it._new && it.item_type !== 'discount' && (
                    <div className="flex gap-2" role="radiogroup" aria-label="Item type">
                      {[['labor', 'Labor'], ['material', 'Part']].map(([v, l]) => (
                        <button key={v} type="button" role="radio" aria-checked={it.item_type === v}
                          onClick={() => updateEditItem(idx, 'item_type', v)}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium min-h-[32px] ${it.item_type === v ? 'bg-blue text-white' : 'bg-background text-ink border border-hairline'}`}>
                          {l}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex flex-col items-center flex-shrink-0 self-start">
                  <button
                    onClick={() => removeEditItem(idx)}
                    className="p-2 text-red-400 hover:bg-red-50 rounded-lg min-h-[44px] flex-shrink-0"
                    aria-label="Remove item"
                  >
                    <Trash2 size={16} />
                  </button>
                  {/* QA#149: ▲▼ reorder the lines (same as the estimate builder). */}
                  <button type="button" aria-label="Move up" disabled={idx === 0}
                    onClick={() => setItems((prev) => { const a = [...prev]; [a[idx - 1], a[idx]] = [a[idx], a[idx - 1]]; return a; })}
                    className="p-1 text-muted hover:text-ink disabled:opacity-20 rounded min-h-[44px] min-w-[44px]">▲</button>
                  <button type="button" aria-label="Move down" disabled={idx === editItems.length - 1}
                    onClick={() => setItems((prev) => { const a = [...prev]; [a[idx], a[idx + 1]] = [a[idx + 1], a[idx]]; return a; })}
                    className="p-1 text-muted hover:text-ink disabled:opacity-20 rounded min-h-[44px] min-w-[44px]">▼</button>
                </div>
              </div>
            ))}
            <Button
              variant="ghost"
              onClick={addEditItem}
              className="mt-2"
            >
              <UpPlus size={14} /> Add item
            </Button>
            <div className="mt-3 pt-3 border-t border-hairline flex justify-between items-center">
              <p className="font-bold">Total</p>
              <p className="font-bold text-xl text-blue">
                {formatCurrency((editItems || []).reduce((s, it) => {
                  const lt = (Number(it.quantity) || 1) * (Number(it.unit_price) || 0);
                  return it.item_type === 'discount' ? s - lt : s + lt;
                }, 0))}
              </p>
            </div>
            {Number(invoice.amount_paid) > 0 && (
              <p className="text-xs text-amber-600 mt-2">
                {formatCurrency(invoice.amount_paid)} already collected — the new total can't go below that (refund or void first).
              </p>
            )}
            <div className="flex gap-2 mt-3">
              <Button variant="secondary" onClick={() => { setEditItems(null); setVoicePending(null); }} disabled={savingItems} className="flex-1">Cancel</Button>
              <Button onClick={saveEditItems} loading={savingItems} className="flex-1">Save changes</Button>
            </div>
          </>
        )}
      </Card>

      {/* Notes. David's 81f: editable at any time (signed or paid too), saves on its own; mic adds text on top (80). */}
      <Card className="mb-4">
        <p className="text-xs text-muted uppercase font-medium mb-1">Notes</p>
        {can('estimates_invoices', 'edit_self')
          ? <AutoSaveField label="" toastLabel="Invoice notes" multiline mic value={invoice.notes || ''} placeholder="Add notes" onSave={v => api.patch(`/invoices/${id}/notes`, { notes: v }).then(refetch)} />
          : <p className="text-sm text-ink whitespace-pre-wrap">{invoice.notes || 'No notes'}</p>}
      </Card>

      {/* Terms */}
      {invoice.terms && (
        <Card className="mb-4">
          <p className="text-xs text-muted uppercase font-medium mb-1">Terms</p>
          <p className="text-sm text-ink whitespace-pre-wrap">{invoice.terms}</p>
        </Card>
      )}

      {/* Payment History */}
      {(payments.length > 0 || refunds.length > 0) && (
        <Card className="mb-4">
          <p className="text-xs text-muted uppercase font-medium mb-3">Payment History</p>
          {/* David's 103e: recorded refunds, as minus lines */}
          {refunds.map((r) => (
            <div key={r.id} className="flex items-center justify-between py-2 border-b border-hairline last:border-0">
              <div>
                <p className="text-sm font-medium text-ink">Refund, {refundMethodLabel(r.method)}</p>
                <p className="text-xs text-muted">{formatDate(r.refunded_at)}{r.note ? ` · ${r.note}` : ''}</p>
              </div>
              <p className="font-semibold text-red-600">-{formatCurrency(r.amount)}</p>
            </div>
          ))}
          {payments.map((p, i) => (
            <div key={i} className="flex items-center justify-between py-2 border-b border-hairline last:border-0">
              <div>
                <p className="text-sm font-medium text-ink">{methodLabel(PAY_METHODS_ALL, p.method)}</p>
                <p className="text-xs text-muted">{formatDate(p.date || p.created_at)}</p>
              </div>
              <p className="font-semibold text-green-600">{formatCurrency(p.amount)}</p>
            </div>
          ))}
        </Card>
      )}

      {/* Follow-up reminders */}
      {!isPaid && hasFollowup && (
        <Card className="mb-4">
          <p className="text-xs text-muted uppercase font-medium mb-2">Follow-up Reminders</p>
          <div className="flex items-center justify-between mb-1">
            <p className="text-sm text-ink">
              <strong>{invoice.followup_count || 0}</strong> reminder{invoice.followup_count !== 1 ? 's' : ''} sent
            </p>
            {invoice.followup_stopped && (
              <span className="text-xs bg-background text-muted px-2 py-0.5 rounded-full">Stopped</span>
            )}
          </div>
          {invoice.followup_last_sent_at && (
            <p className="text-xs text-muted mb-3">
              Last sent: {formatDate(invoice.followup_last_sent_at)}
            </p>
          )}
          <div className="flex gap-2">
            {!invoice.followup_stopped ? (
              <Button size="sm" variant="outlined" onClick={() => setStopModal(true)} className="flex-1">
                Stop Reminders
              </Button>
            ) : (
              <Button size="sm" variant="outlined" onClick={() => setResumeModal(true)} className="flex-1">
                Resume Reminders
              </Button>
            )}
          </div>
        </Card>
      )}

      {/* Unpaid reminder */}
      {!isPaid && (
        <Card className="mb-4 border border-amber-200 bg-amber-50">
          <p className="text-sm font-medium text-amber-800">This invoice has an outstanding balance.</p>
          {/* David 2026-12-22: due the day the job is completed; before that there is no date. */}
          <p className="text-xs text-amber-600 mt-0.5">Due: {invoice.due_date ? formatDateOnly(invoice.due_date) : 'On completion'}</p>
        </Card>
      )}

      {/* Actions */}
      {(invoice.status === 'draft' || invoice.status === 'sent') && (
        <div className="mb-4">
          <Button onClick={openSendModal} className="w-full">
            Send Invoice
          </Button>
        </div>
      )}
      {!isPaid && can('payments_refunds','edit_self') && (
        <div className="flex flex-col gap-2 mb-4">
          <Button onClick={() => setPaymentModal(true)} className="w-full">
            Charge Payment
          </Button>
          {/* Card buttons only when this company has its own card account (never someone else's). */}
          {cardReady ? (
          <div className="grid grid-cols-2 gap-2">
            <Button
              onClick={handleScanpayQr}
              disabled={scanpayLoading}
            >
              {scanpayLoading ? '…' : '📲 ScanPay QR'}
            </Button>
            <Button
              onClick={openLinkModal}
              disabled={scanpayLoading}
            >
              {scanpayLoading ? '…' : '🔗 Send Payment Link'}
            </Button>
          </div>
          ) : (
            <p className="text-xs text-muted">Card payments are not set up for your company. An admin can add your ScanPay account in Settings, Payment Methods.</p>
          )}
        </div>
      )}
      {/* David's 77: Add tax on the invoice (inherited from the estimate, or set here) */}
      <InvoiceTaxCard invoice={invoice} onChanged={refetch} request={taxRequest} />
      <VoiceLinesDialog isOpen={showVoice} onClose={() => setShowVoice(false)} docType="invoice" onLines={applyVoice} />
      {/* David's 107: keep "receipt sent", and the receipt and the invoice can be sent again any
          number of times (same pop-ups as the first send). */}
      {(isPaid || isPartiallyPaid) && !invoice.receipt_sent && (
        <div className="mb-4">
          <Button variant="outlined" onClick={openReceiptModal} className="w-full">
            Send Receipt
          </Button>
        </div>
      )}
      {(isPaid || isPartiallyPaid) && invoice.receipt_sent && (
        <div className="mb-4 space-y-2">
          <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-3 py-2.5 text-sm font-medium text-green-700">
            <CheckCircle size={16} /> Receipt sent{invoice.receipt_sent_at ? ` ${formatDate(invoice.receipt_sent_at)}` : ''}
          </div>
          <Button variant="outlined" onClick={openReceiptModal} className="w-full">
            Resend Receipt
          </Button>
        </div>
      )}
      {!['draft', 'sent', 'void', 'cancelled'].includes(invoice.status) && (
        <div className="mb-4">
          <Button variant="outlined" onClick={openSendModal} className="w-full">
            Resend Invoice
          </Button>
        </div>
      )}
      {['draft', 'sent'].includes(invoice.status) && (
      <div className="mb-4">
        <Button
          variant="ghost"
          onClick={() => setShowSignature(true)}
          className="w-full"
        >
          ✍️ Capture Signature
        </Button>
      </div>
      )}

      {paidNet > 0 && can('payments_refunds', 'edit_self') && canDo('refunds') && (
        <div className="mb-4">
          <Button variant="outlined" onClick={() => setRefundForm({ amount: creditDue > 0 ? creditDue.toFixed(2) : '', method: 'cash', date: format(new Date(), 'yyyy-MM-dd'), note: '' })} className="w-full">
            Record Refund
          </Button>
        </div>
      )}

      {invoice.status !== 'void' && !isPaid && !isPartiallyPaid && !(Number(invoice.amount_paid) > 0) && can('estimates_invoices', 'full') && (
        <div className="mb-4">
          <Button variant="outlined" onClick={() => setShowDeleteInvoice(true)} className="w-full text-red-600 border-red-300 hover:bg-red-50">
            Delete Invoice
          </Button>
        </div>
      )}
      <Modal
        isOpen={showDeleteInvoice}
        onClose={() => !deletingInvoice && setShowDeleteInvoice(false)}
        title="Delete Invoice"
        footer={
          <>
            <Button variant="outlined" disabled={deletingInvoice} onClick={() => setShowDeleteInvoice(false)}>Cancel</Button>
            <Button loading={deletingInvoice} className="bg-red-600 hover:bg-red-700 border-red-600" onClick={async () => {
              setDeletingInvoice(true);
              try {
                await api.delete(`/invoices/${invoice.id}`);
                showSnack('Invoice deleted', 'success');
                setShowDeleteInvoice(false);
                if (invoice.estimate_id) navigate(`/estimates/${invoice.estimate_id}`);
                else if (invoice.job_id) navigate(`/jobs/${invoice.job_id}`);
                else navigate(-1);
              } catch (err) {
                showSnack(err?.response?.data?.error || 'Failed to delete invoice', 'error');
              } finally { setDeletingInvoice(false); }
            }}>Delete</Button>
          </>
        }
      >
        <p className="text-sm text-ink">Delete {invoice.invoice_number}? This cannot be undone. Its estimate can be converted to a new invoice.</p>
      </Modal>

      {/* P2.27 #3: overpayment confirm — shown when the payment exceeds the balance */}
      <Modal
        isOpen={!!overpayWarn}
        onClose={() => setOverpayWarn(null)}
        title="Payment exceeds balance"
        footer={
          <>
            <Button variant="outlined" onClick={() => setOverpayWarn(null)}>Cancel</Button>
            <Button loading={acting} onClick={() => handlePayment(true)}>Record anyway</Button>
          </>
        }
      >
        <p className="text-sm text-ink">{overpayWarn}</p>
      </Modal>

      {/* Payment Modal */}
      <Modal
        isOpen={paymentModal}
        onClose={() => setPaymentModal(false)}
        title="Record Payment"
        footer={
          <>
            <Button variant="outlined" onClick={() => setPaymentModal(false)}>Cancel</Button>
            {/* QA#29: arrow fn so the click event is NOT passed in as confirmOverpayment (it was
                truthy, which skipped the server's overpayment check every time). */}
            <Button loading={acting} onClick={() => handlePayment()}>Record</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Amount"
            type="number"
            value={paymentForm.amount}
            onChange={e => setPaymentForm(p => ({ ...p, amount: e.target.value }))}
            placeholder="0.00"
          />
          <Select
            label="Payment Method"
            value={paymentForm.method}
            onChange={e => setPaymentForm(p => ({ ...p, method: e.target.value }))}
            options={PAY_OPTIONS}
          />
          <CollectedBy showSource={!!invoice?.job_has_source && canDo('see_job_source')} value={paymentForm.collected_by} method={paymentForm.method} onChange={v => setPaymentForm(p => ({ ...p, collected_by: v }))} />
          <Input
            label="Notes (optional)"
            value={paymentForm.notes}
            onChange={e => setPaymentForm(p => ({ ...p, notes: e.target.value }))}
            placeholder="Check #1234..."
          />
        </div>
      </Modal>

      {/* Record Refund Modal (David's 103e) */}
      <Modal
        isOpen={!!refundForm}
        onClose={() => setRefundForm(null)}
        title="Record Refund"
        footer={
          <>
            <Button variant="outlined" onClick={() => setRefundForm(null)}>Cancel</Button>
            <Button loading={acting} disabled={!(Number(refundForm?.amount) > 0) || Number(refundForm?.amount) > paidNet + 0.004} onClick={() => handleRefund()}>Record Refund</Button>
          </>
        }
      >
        {refundForm && (
        <div className="space-y-4">
          <p className="text-sm text-ink">Records money you gave back to the customer. It does not send money; do the refund in cash, Zelle, your card processor or the ScanPay account first.</p>
          {creditDue > 0 && <p className="text-sm text-orange-600">Customer credit: {formatCurrency(creditDue)}</p>}
          <Input
            label={`Amount (up to ${formatCurrency(paidNet)})`}
            type="number"
            value={refundForm.amount}
            onChange={e => setRefundForm(p => ({ ...p, amount: e.target.value }))}
            placeholder="0.00"
          />
          <Select
            label="How it was refunded"
            value={refundForm.method}
            onChange={e => setRefundForm(p => ({ ...p, method: e.target.value }))}
            options={REFUND_METHODS}
          />
          <Input
            label="Date"
            type="date"
            value={refundForm.date}
            onChange={e => setRefundForm(p => ({ ...p, date: e.target.value }))}
          />
          <Input
            label="Note (optional)"
            value={refundForm.note}
            onChange={e => setRefundForm(p => ({ ...p, note: e.target.value }))}
            placeholder="Reason or reference"
          />
        </div>
        )}
      </Modal>

      {/* Signature Modal */}
      <Modal
        isOpen={showSignature}
        onClose={() => setShowSignature(false)}
        title="Capture Signature"
      >
        <SignaturePad
          onSave={handleCaptureSignature}
          onCancel={() => setShowSignature(false)}
        />
      </Modal>

      {/* ScanPay QR Modal */}
      <Modal isOpen={!!scanpayQr} onClose={() => setScanpayQr(null)} title="Scan to Pay">
        {scanpayQr && (
          <div className="flex flex-col items-center gap-4 py-2">
            <p className="text-2xl font-bold text-green-600">{formatCurrency(scanpayAmount)}</p>
            {scanpayQr.qr_data_url ? (
              <img src={scanpayQr.qr_data_url} alt="ScanPay QR code" className="w-60 h-60 rounded-lg" />
            ) : (
              <div className="w-60 h-60 bg-background rounded-lg flex items-center justify-center text-muted text-sm">QR unavailable</div>
            )}
            <div className="flex items-center gap-2 text-sm text-muted">
              <span className="w-4 h-4 border-2 border-blue border-t-transparent rounded-full animate-spin inline-block" />
              Waiting for payment…
            </div>
            <Button variant="ghost" onClick={() => copyLink(scanpayQr.payment_url)} className="w-full">📋 Copy Link</Button>
            <Button variant="ghost-muted" onClick={() => setScanpayQr(null)} className="w-full">Cancel</Button>
          </div>
        )}
      </Modal>

      {/* ScanPay Link Modal */}
      <Modal isOpen={!!scanpayLink} onClose={() => setScanpayLink(null)} title="Payment Link Sent">
        {scanpayLink && (
          <div className="flex flex-col items-center gap-4 py-2">
            <p className="text-2xl font-bold text-blue">{formatCurrency(scanpayAmount)}</p>
            {scanpayLink.sms_sent && scanpayLink.phone_used && (
              <div className="w-full bg-green-50 text-green-700 text-sm rounded-lg px-3 py-2 text-center">SMS sent to {scanpayLink.phone_used}</div>
            )}
            <div className="w-full">
              <label className="block text-xs text-muted mb-1">Payment Link</label>
              <div className="flex items-center gap-2">
                <input readOnly value={scanpayLink.payment_url} className="flex-1 border border-hairline rounded-xl px-3 py-2.5 text-sm min-h-[44px]" />
                <button onClick={() => copyLink(scanpayLink.payment_url)} className="px-3 py-2.5 border border-hairline rounded-xl text-sm min-h-[44px]">📋</button>
              </div>
            </div>
            <div className="flex items-center gap-2 text-sm text-muted">
              <span className="w-4 h-4 border-2 border-blue border-t-transparent rounded-full animate-spin inline-block" />
              Waiting for payment…
            </div>
            <Button variant="ghost-muted" onClick={() => setScanpayLink(null)} className="w-full">Cancel</Button>
          </div>
        )}
      </Modal>

      {/* Stop Reminders Modal */}
      <Modal
        isOpen={stopModal}
        onClose={() => setStopModal(false)}
        title="Stop Reminders"
        footer={
          <>
            <Button variant="outlined" onClick={() => setStopModal(false)}>Cancel</Button>
            <Button variant="danger" loading={acting} onClick={handleStopReminders}>Stop</Button>
          </>
        }
      >
        <p className="text-ink">Stop all follow-up reminders for this invoice?</p>
      </Modal>

      {/* Resume Reminders Modal */}
      <Modal
        isOpen={resumeModal}
        onClose={() => setResumeModal(false)}
        title="Resume Reminders"
        footer={
          <>
            <Button variant="outlined" onClick={() => setResumeModal(false)}>Cancel</Button>
            <Button loading={acting} onClick={handleResumeReminders}>Resume</Button>
          </>
        }
      >
        <p className="text-ink">Resume automatic follow-up reminders for this invoice?</p>
      </Modal>

      {/* P2.41 #4: Send Payment Link picker (recipient + channel) */}
      <Modal
        isOpen={showLinkModal}
        onClose={() => !scanpayLoading && setShowLinkModal(false)}
        title="Send Payment Link"
        footer={
          <>
            <Button variant="outlined" disabled={scanpayLoading} onClick={() => setShowLinkModal(false)}>Cancel</Button>
            <Button loading={scanpayLoading} onClick={handleScanpayLink}>Send Link</Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-ink">Send a secure payment link for <span className="font-semibold">{formatCurrency(scanpayAmount)}</span>.</p>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={linkSendEmail} onChange={e => setLinkSendEmail(e.target.checked)} />
            <span className="text-sm text-ink">Email</span>
          </label>
          {linkSendEmail && (
            <input type="email" value={linkEmail} onChange={e => setLinkEmail(e.target.value)} placeholder="customer@email.com"
              className="w-full rounded-xl border border-hairline px-3 py-2 text-sm min-h-[44px] focus:outline-none focus:ring-2 focus:ring-blue" />
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={linkSendSms} onChange={e => setLinkSendSms(e.target.checked)} />
            <span className="text-sm text-ink">SMS</span>
          </label>
          {linkSendSms && (
            <input type="tel" value={linkPhone} onChange={e => setLinkPhone(e.target.value)} placeholder="(555) 123-4567"
              className="w-full rounded-xl border border-hairline px-3 py-2 text-sm min-h-[44px] focus:outline-none focus:ring-2 focus:ring-blue" />
          )}
        </div>
      </Modal>

      {/* Send Invoice Modal */}
      <Modal
        isOpen={showSendModal}
        onClose={() => !sending && setShowSendModal(false)}
        title={['draft', 'sent'].includes(invoice.status) ? 'Send Invoice' : 'Resend Invoice'}
        footer={
          <>
            <Button variant="outlined" disabled={sending} onClick={() => setShowSendModal(false)}>Cancel</Button>
            <Button loading={sending} onClick={handleSendConfirm}>{['draft', 'sent'].includes(invoice.status) ? 'Send Invoice' : 'Resend Invoice'}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <p className="text-xs text-muted uppercase font-medium mb-2">Email Recipients</p>
            {sendEmails.length === 0 && <p className="text-sm text-muted">No emails on file.</p>}
            {sendEmails.map((entry, i) => (
              <label key={i} className="flex items-center gap-2 py-1">
                <input
                  type="checkbox"
                  checked={entry.checked}
                  onChange={e => setSendEmails(prev => prev.map((p, idx) => idx === i ? { ...p, checked: e.target.checked } : p))}
                />
                <span className="text-sm text-ink">{entry.value}</span>
              </label>
            ))}
            <div className="flex items-center gap-2 mt-2">
              <input
                type="email"
                value={newEmail}
                onChange={e => setNewEmail(e.target.value)}
                placeholder="Add email..."
                className="flex-1 rounded-xl border border-hairline px-3 py-2 text-sm min-h-[40px] focus:outline-none focus:ring-2 focus:ring-blue"
              />
              <Button variant="outlined" onClick={handleAddSendEmail} className="text-sm">Add</Button>
            </div>
          </div>
          <div>
            <p className="text-xs text-muted uppercase font-medium mb-2">SMS / Phone Recipients</p>
            {sendPhones.length === 0 && <p className="text-sm text-muted">No phones on file.</p>}
            {sendPhones.map((entry, i) => (
              <label key={i} className="flex items-center gap-2 py-1">
                <input
                  type="checkbox"
                  checked={entry.checked}
                  onChange={e => setSendPhones(prev => prev.map((p, idx) => idx === i ? { ...p, checked: e.target.checked } : p))}
                />
                <span className="text-sm text-ink">{entry.value}</span>
              </label>
            ))}
            <div className="flex items-center gap-2 mt-2">
              <input
                type="tel"
                value={newPhone}
                onChange={e => setNewPhone(e.target.value)}
                placeholder="Add phone..."
                className="flex-1 rounded-xl border border-hairline px-3 py-2 text-sm min-h-[40px] focus:outline-none focus:ring-2 focus:ring-blue"
              />
              <Button variant="outlined" onClick={handleAddSendPhone} className="text-sm">Add</Button>
            </div>
          </div>
          <label className="flex items-center gap-2 pt-2 border-t border-hairline">
            <input
              type="checkbox"
              checked={saveContactsToProfile}
              onChange={e => setSaveContactsToProfile(e.target.checked)}
            />
            <span className="text-xs text-muted">Save new contacts to customer profile</span>
          </label>
        </div>
      </Modal>

      {/* Send Receipt Modal */}
      <Modal
        isOpen={showReceiptModal}
        onClose={() => !receiptSubmitting && setShowReceiptModal(false)}
        title="Send Receipt"
        footer={
          <>
            <Button variant="outlined" disabled={receiptSubmitting} onClick={() => setShowReceiptModal(false)}>Cancel</Button>
            <Button loading={receiptSubmitting} onClick={handleSendReceipt}>Send Receipt</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <p className="text-xs text-muted uppercase font-medium mb-2">Email Recipients</p>
            {receiptEmails.length === 0 && <p className="text-sm text-muted">No emails on file.</p>}
            {receiptEmails.map((entry, i) => (
              <label key={i} className="flex items-center gap-2 py-1">
                <input
                  type="checkbox"
                  checked={entry.checked}
                  onChange={e => setReceiptEmails(prev => prev.map((p, idx) => idx === i ? { ...p, checked: e.target.checked } : p))}
                />
                <span className="text-sm text-ink">{entry.value}</span>
              </label>
            ))}
            <div className="flex items-center gap-2 mt-2">
              <input
                type="email"
                value={receiptNewEmail}
                onChange={e => setReceiptNewEmail(e.target.value)}
                placeholder="Add email..."
                className="flex-1 rounded-xl border border-hairline px-3 py-2 text-sm min-h-[40px] focus:outline-none focus:ring-2 focus:ring-blue"
              />
              <Button variant="outlined" onClick={handleAddReceiptEmail} className="text-sm">Add</Button>
            </div>
          </div>
          <div>
            <p className="text-xs text-muted uppercase font-medium mb-2">SMS / Phone Recipients</p>
            {receiptPhones.length === 0 && <p className="text-sm text-muted">No phones on file.</p>}
            {receiptPhones.map((entry, i) => (
              <label key={i} className="flex items-center gap-2 py-1">
                <input
                  type="checkbox"
                  checked={entry.checked}
                  onChange={e => setReceiptPhones(prev => prev.map((p, idx) => idx === i ? { ...p, checked: e.target.checked } : p))}
                />
                <span className="text-sm text-ink">{entry.value}</span>
              </label>
            ))}
            <div className="flex items-center gap-2 mt-2">
              <input
                type="tel"
                value={receiptNewPhone}
                onChange={e => setReceiptNewPhone(e.target.value)}
                placeholder="Add phone..."
                className="flex-1 rounded-xl border border-hairline px-3 py-2 text-sm min-h-[40px] focus:outline-none focus:ring-2 focus:ring-blue"
              />
              <Button variant="outlined" onClick={handleAddReceiptPhone} className="text-sm">Add</Button>
            </div>
          </div>
          <label className="flex items-center gap-2 pt-2 border-t border-hairline">
            <input
              type="checkbox"
              checked={receiptSaveToProfile}
              onChange={e => setReceiptSaveToProfile(e.target.checked)}
            />
            <span className="text-xs text-muted">Save new contacts to customer profile</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={receiptSendReview}
              onChange={e => setReceiptSendReview(e.target.checked)}
            />
            <span className="text-xs text-muted">Include review request link</span>
          </label>
        </div>
      </Modal>
    </div>
  );
}
