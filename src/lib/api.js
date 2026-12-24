import axios from 'axios';
import { clearSession, recover, tokenIsForThisTab } from './session';
import { clearTyped } from './unsaved';

const api = axios.create({
  baseURL: (import.meta.env.VITE_API_URL || 'http://localhost:3000') + '/api',
});

api.interceptors.request.use((config) => {
  // Another tab switched to another company: this page's requests must not go out with that pass
  // (CompanyGate shows the choice to go on).
  if (!tokenIsForThisTab()) {
    return Promise.reject(Object.assign(new Error('This page belongs to another company'), { otherCompany: true, config }));
  }
  const token = localStorage.getItem('up_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ─── Session recovery on 401 ─────────────────────────────────────────────────
// P0 (2026-08-14). This interceptor used to hard-log-out on ANY 401: clear the
// token, redirect to /login, no questions asked. Meanwhile up_refresh_token was
// being stored at login and never used by anything. So a single expired access
// token: or one unlucky request: ended the session outright.
//
// Now a 401 buys ONE refresh-and-retry. Only if the refresh itself fails is the
// session actually over. This mirrors the Android client, which has had the same
// flow since P2.2 (CrmRepository.call/tryRefresh).
//
// Rules that keep this from making things worse:
//  - Only 401 triggers it. A 429 or a 5xx is NOT an auth failure and must never
//    clear the token: that conflation is what logged David out of prod.
//  - Auth endpoints are excluded, so a wrong-password 401 is not a dead session.
//  - Concurrent 401s share ONE in-flight refresh (the promise below). Without
//    this, a dashboard firing six parallel requests would rotate the refresh
//    token six times and five of them would lose the race.
//  - One retry, never a loop: the retried request is flagged, so if it 401s
//    again we log out instead of refreshing forever.
const AUTH_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/recover'];
// These go out by themselves; they do not mean the person saved what they typed.
const BACKGROUND = ['/uploads', '/notifications', '/gps', '/auth/switch', '/auth/recover', '/auth/refresh', '/auth/logout', '/auth/confirm'];
const isSave = (c) => ['post', 'put', 'patch'].includes(c?.method) && !BACKGROUND.some((p) => (c.url || '').includes(p));
const isAuthPath = (url = '') => AUTH_PATHS.some((p) => url.includes(p));

const endSession = () => {
  clearSession();
  // Guard against redirect loops when a 401 happens on the login page itself.
  if (!window.location.pathname.startsWith('/login')) {
    // A link from an alert is kept: it opens after sign-in.
    const { pathname, search } = window.location;
    window.location.href = /[?&]co=/.test(search) ? `/login?next=${encodeURIComponent(pathname + search)}` : '/login';
  }
};

let refreshInFlight = null;

// Resolves to the new access token, or null if the session is genuinely dead.
// Uses a bare axios instance so it cannot recurse back through this interceptor.
function refreshAccessToken() {
  if (refreshInFlight) return refreshInFlight;

  const refreshToken = localStorage.getItem('up_refresh_token');
  if (!refreshToken) return Promise.resolve(null);

  refreshInFlight = axios
    .post(api.defaults.baseURL + '/auth/refresh', { refresh_token: refreshToken })
    .then((res) => {
      const { token, refresh_token: rotated } = res.data || {};
      // Another tab switched company while this was on its way: its pass stays.
      if (!token || localStorage.getItem('up_refresh_token') !== refreshToken) return null;
      localStorage.setItem('up_token', token);
      if (rotated) localStorage.setItem('up_refresh_token', rotated);
      return token;
    })
    .catch(() => null)
    .finally(() => { refreshInFlight = null; });

  return refreshInFlight;
}

let recovering = null;
const recoverOnce = () => (recovering ||= recover());

api.interceptors.response.use(
  (response) => {
    if (isSave(response.config)) clearTyped();
    return response;
  },
  async (error) => {
    const { response, config } = error;
    if (error.otherCompany) return Promise.reject(error);

    // No response at all = network/offline. Keep the session; the user is not
    // logged out because their wifi dropped.
    if (!response || response.status !== 401) return Promise.reject(error);
    if (!config || config._retriedAfterRefresh || isAuthPath(config.url)) {
      if (response.status === 401 && !isAuthPath(config?.url)) endSession();
      return Promise.reject(error);
    }

    const newToken = await refreshAccessToken();
    if (!tokenIsForThisTab()) return Promise.reject(Object.assign(error, { otherCompany: true }));
    if (!newToken) {
      // Removed from this company only: the person goes on in another of their companies.
      if (response.data?.reason === 'not_active' && await recoverOnce()) return new Promise(() => {});
      endSession();
      return Promise.reject(error);
    }

    // Mutate rather than spread: on axios 1.x config.headers is an AxiosHeaders
    // instance, and spreading it into a plain object drops its prototype.
    // (The request interceptor above would re-apply the token anyway, since
    // up_token is already updated: this is just explicit.)
    config._retriedAfterRefresh = true;
    if (config.headers) config.headers.Authorization = `Bearer ${newToken}`;
    return api(config);
  }
);

export default api;

// ─── Helpers ─────────────────────────────────────────────────────────────────

// Canonical job-status palette — must match skills/ui-design-system.md §1
// and android AppColors.jobStatus() in Theme.kt.
export const statusColor = (status) => ({
  unscheduled: '#6B7280',
  scheduled:   '#2D6FC2',
  en_route:    '#F97316',
  in_progress: '#0EA5E9',
  holding:     '#D97706',
  follow_up:   '#7C3AED',
  completed:   '#16A34A',
  cancelled:   '#DC2626',
  deleted:     '#9CA3AF',
}[status] || '#6B7280');

export const statusLabel = (status) => status === 'follow_up' ? 'Follow-up' :
  (status || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

export const formatMoney = (n) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n || 0);

export const formatDate = (d) => d
  ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  : '—';

// QA#5: DATE-only columns (due_date) arrive as "YYYY-MM-DDT00:00:00.000Z" (UTC midnight).
// formatDate reads them in the browser's zone, so US users saw the day before. Read the
// calendar day in UTC instead. Use this for date-only fields, formatDate for timestamps.
export const formatDateOnly = (d) => {
  if (!d) return '—';
  const s = String(d);
  const dt = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00Z` : s);
  return isNaN(dt.getTime())
    ? '—'
    : dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};

// QA#18: one display format for US numbers (Android util/PhoneFormat.kt is the twin).
// Display only; tel:/sms: links keep the raw number.
export const formatPhone = (raw) => {
  if (!raw) return '';
  let d = String(raw).replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : String(raw).trim();
};

export const formatTime = (t) => t
  ? new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  : '—';

export const formatMinutes = (mins) => {
  const h = Math.floor((mins || 0) / 60);
  const m = (mins || 0) % 60;
  return h > 0 ? `${h} hrs ${m} min` : `${m} min`;
};

// ─── AUTH ─────────────────────────────────────────────────────────────────────
export const authApi = {
  login: (email, password) =>
    api.post('/auth/login', { email, password }),
  register: (data) =>
    api.post('/auth/register', data),
  me: () =>
    api.get('/auth/me'),
  logout: () =>
    api.post('/auth/logout'),
  updateProfile: (data) =>
    api.put('/auth/me', data),
  changePassword: (current_password, new_password) =>
    api.put('/auth/change-password', { current_password, new_password, device_token: localStorage.getItem('up_web_push_token') || undefined }),
  changeEmail: (email, current_password, code) =>
    api.put('/auth/email', { email, current_password, code }),
  forgot: (email) => api.post('/auth/forgot', { email }),
  // Phone code protection (one login, several companies)
  protection: () => api.get('/auth/protection'),
  phoneCode: (phone, current_password) => api.post('/auth/phone/code', { phone, current_password }),
  savePhone: (code) => api.put('/auth/phone', { code }),
};

// ─── JOBS ─────────────────────────────────────────────────────────────────────
export const jobsApi = {
  list: (params) =>
    api.get('/jobs', { params }),

  today: () =>
    api.get('/jobs/today'),

  get: (id) =>
    api.get(`/jobs/${id}`),

  create: (data) =>
    api.post('/jobs', {
      customer_id: data.customer_id,
      title: data.title,
      description: data.description,
      type: data.type,
      priority: data.priority,
      assigned_to: data.assigned_to,
      assigned_roster_tech_id: data.assigned_roster_tech_id,
      scheduled_start: data.scheduled_start,
      scheduled_local: data.scheduled_local,
      scheduled_end_local: data.scheduled_end_local, // QA#39: arrival-window end (Android sends it)
      scheduled_end: data.scheduled_end,
      lat: data.lat,
      lng: data.lng,
      address: data.address,
      city: data.city,
      state: data.state,
      zip: data.zip,
      notes: data.notes,
      internal_notes: data.internal_notes,
      source_type: data.source_type,
      job_source_id: data.job_source_id,
      ad_channel_id: data.ad_channel_id,
      ad_channel_custom: data.ad_channel_custom,
      line_items: data.line_items || [],
      linked_job_id: data.linked_job_id,
      notify_sms: data.notify_sms,
      notify_email: data.notify_email,
      notify_push: data.notify_push,
      // These were missing from this list, so the server never got them from web:
      auto_dispatch: data.auto_dispatch,             // David's 84 (Auto dispatch pick)
      from_paste: data.from_paste,                   // David's 84 (Paste Ticket jobs)
      service_location_id: data.service_location_id, // David's 112 (company site)
    }),

  update: (id, data) =>
    api.put(`/jobs/${id}`, {
      title: data.title,
      description: data.description,
      type: data.type,
      priority: data.priority,
      assigned_to: data.assigned_to,
      assigned_roster_tech_id: data.assigned_roster_tech_id,
      scheduled_start: data.scheduled_start,
      scheduled_local: data.scheduled_local,
      scheduled_end_local: data.scheduled_end_local, // QA#39: arrival-window end (Android sends it)
      follow_up_local: data.follow_up_local,         // David 2026-12-24: follow-up date; '' removes it
      scheduled_end: data.scheduled_end,
      lat: data.lat,
      lng: data.lng,
      address: data.address,
      city: data.city,
      state: data.state,
      zip: data.zip,
      notes: data.notes,
      internal_notes: data.internal_notes,
      source_type: data.source_type,
      job_source_id: data.job_source_id,
      ad_channel_id: data.ad_channel_id,
      ad_channel_custom: data.ad_channel_custom,
      line_items: data.line_items,
      tech_permissions: data.tech_permissions,
      profit_override: data.profit_override,
      override_source_pct: data.override_source_pct,
      override_tech_pct: data.override_tech_pct,
      service_location_id: data.service_location_id, // David's 112; left out (undefined) unless the site changed
    }),

  updateStatus: (id, status, notes) =>
    api.post(`/jobs/${id}/status`, { status, notes }),

  delete: (id) =>
    api.delete(`/jobs/${id}`),

  parseTicket: (text) =>
    api.post('/jobs/parse-ticket', { text }),

  dispatch: (id, tech_lat = 0, tech_lng = 0) =>
    api.post(`/jobs/${id}/dispatch`, { tech_lat, tech_lng }),

  sendToPartner: (id, partner_company_id, notes, tech_permissions) =>
    api.post(`/jobs/${id}/send-to-partner`, {
      partner_company_id,
      notes,
      tech_permissions: tech_permissions || {
        add_notes: true, collect_payments: true, take_photos: true,
        add_parts: false, edit_details: false, cancel_job: false,
        view_history: true,
      },
    }),

  confirmPartnerStatus: (id, action) =>
    api.post(`/jobs/${id}/confirm-partner-status`, { action }),

  updateReminderMethod: (id, reminder_method) =>
    api.patch(`/jobs/${id}/reminder-method`, { reminder_method }),

  // David 2026-12-23: change the close date of a closed job ("Can reopen jobs").
  setCloseDate: (id, close_date) =>
    api.patch(`/jobs/${id}/close-date`, { close_date }),

  complete: (id, data) =>
    api.post(`/jobs/${id}/complete`, data),

  getCompletion: (id) =>
    api.get(`/jobs/${id}/completion`),

  confirmCompletion: (id) =>
    api.post(`/jobs/${id}/completion/confirm`),

  // Release held (pending-review) earnings. Backend guards via canApproveEarnings.
  approveEarnings: (id) =>
    api.post(`/jobs/${id}/approve-earnings`),

  // Mirror Android: restore an archived job by flipping status back to unscheduled
  // (there is no /jobs/:id/restore route; Android uses updateJobStatus("unscheduled")).
  restore: (id) =>
    api.post(`/jobs/${id}/status`, { status: 'unscheduled' }),

  addPhoto: (id, photo_url) =>
    api.post(`/jobs/${id}/photos`, { photo_url }),

  arrived: (id) =>
    api.post(`/jobs/${id}/arrived`),

  getParts: (id) =>
    api.get(`/jobs/${id}/parts`),

  partnerParts: (id) => api.get(`/jobs/${id}/partner-parts`),   // David's 102 item 23
  partOptions: (id) => api.get(`/jobs/${id}/parts/options`),   // David's 102 items 21/22
  savePart: (id, data) =>
    api.post(`/jobs/${id}/parts`, data),

  updatePart: (id, partId, data) =>
    api.put(`/jobs/${id}/parts/${partId}`, data),

  deletePart: (id, partId) =>
    api.delete(`/jobs/${id}/parts/${partId}`),
};

// ─── CUSTOMERS ────────────────────────────────────────────────────────────────
export const customersApi = {
  list: (params) =>
    api.get('/customers', { params }),

  get: (id) =>
    api.get(`/customers/${id}`),

  // Texting consent record (David 2026-12-18); shown only when the server switch is on.
  getSmsConsent: (id) =>
    api.get(`/customers/${id}/sms-consent`),
  recordSmsConsent: (id, body) =>
    api.post(`/customers/${id}/sms-consent`, body),

  create: (data) =>
    api.post('/customers', {
      first_name: data.first_name,
      last_name: data.last_name,
      email: data.email,
      phone: data.phone,
      phone2: data.phone2,
      address: data.address,
      city: data.city,
      state: data.state,
      zip: data.zip,
      type: data.type,
      notes: data.notes,
      tags: data.tags,
      contact_name: data.contact_name,
      tax_id: data.tax_id,
    }),

  // David's 112: a company's service locations (HQ first, from the customer's own address)
  locations: (id) => api.get(`/customers/${id}/locations`),
  addLocation: (id, data) => api.post(`/customers/${id}/locations`, data),
  updateLocation: (id, locId, data) => api.put(`/customers/${id}/locations/${locId}`, data),
  removeLocation: (id, locId) => api.delete(`/customers/${id}/locations/${locId}`),

  update: (id, data) =>
    api.put(`/customers/${id}`, data),

  // QA#24: no `delete` wrapper. Customers are permanent (the server refuses
  // DELETE /customers/:id); the old unused wrapper was removed.

  getStats: (id) =>
    api.get(`/customers/${id}/stats`),

  getHistory: (id, exclude_job_id) =>
    api.get(`/customers/${id}/history`, { params: { exclude_job_id } }),

  getContacts: (id) =>
    api.get(`/customers/${id}/contacts`),

  addContact: (id, type, value, label) =>
    api.post(`/customers/${id}/contacts`, { type, value, label }),

  updateContact: (contactId, value, label) =>
    api.put(`/customers/contacts/${contactId}`, { value, label }),

  deleteContact: (contactId) =>
    api.delete(`/customers/contacts/${contactId}`),
};

// ─── ESTIMATES ────────────────────────────────────────────────────────────────
export const estimatesApi = {
  list: (params) =>
    api.get('/estimates', { params }),

  get: (id) =>
    api.get(`/estimates/${id}`),

  create: (data) =>
    api.post('/estimates', {
      customer_id: data.customer_id,
      job_id: data.job_id,
      title: data.title,
      notes: data.notes,
      terms: data.terms,
      valid_until: data.valid_until,
      line_items: data.line_items || [],
      discount_pct: data.discount_pct,
    }),

  update: (id, data) =>
    api.put(`/estimates/${id}`, {
      title: data.title,
      notes: data.notes,
      terms: data.terms,
      valid_until: data.valid_until,
      line_items: data.line_items,
      discount_pct: data.discount_pct,
      status: data.status,
    }),

  send: (id, options = {}) =>
    api.post(`/estimates/${id}/send`, {
      send_sms: options.send_sms ?? true,
      send_email: options.send_email ?? true,
      emails: options.emails || [],
      phones: options.phones || [],
    }),

  approve: (id, signature_url, signer_name) =>
    api.post(`/estimates/${id}/approve`, { signature_url, signer_name }),

  convertToInvoice: (id) =>
    api.post(`/estimates/${id}/convert-to-invoice`),

  updateDepositSettings: (id, deposit_required, deposit_amount, deposit_type) =>
    api.put(`/estimates/${id}/deposit-settings`, { deposit_required, deposit_amount, deposit_type }),

  collectDeposit: (id, amount_collected, payment_method, collected_by) =>
    api.post(`/estimates/${id}/collect-deposit`, { amount_collected, payment_method, ...(collected_by ? { collected_by } : {}) }),

  // P2.38: estimate deposit via ScanPay (QR + link + status poll).
  depositScanpayQr: (id) =>
    api.post(`/estimates/${id}/deposit-scanpay-qr`),
  depositScanpayLink: (id, method = 'both') =>
    api.post(`/estimates/${id}/deposit-scanpay-link`, { method }),
  depositStatus: (id) =>
    api.get(`/estimates/${id}/deposit-status`),

  saveTiers: (id, tiers) =>
    api.post(`/estimates/${id}/tiers`, { tiers }),

  getTiers: (id) =>
    api.get(`/estimates/${id}/tiers`),

  selectTier: (id, tier_id) =>
    api.post(`/estimates/${id}/select-tier`, { tier_id }),

  captureSignature: (id, signature_data, signer_name) =>
    api.post(`/estimates/${id}/sign`, { signature: signature_data, signer_name }),

  // Backend wants JSON { url, photo_type } (it appends the url to
  // before_photos/after_photos). Upload the file to /uploads first, then send
  // the url — mirror the web job-photo 2-step.
  addPhoto: (id, { url, photo_type = 'before' }) =>
    api.post(`/estimates/${id}/add-photo`, { url, photo_type }),

  delete: (id) =>
    api.delete(`/estimates/${id}`),
};

// ─── INVOICES ─────────────────────────────────────────────────────────────────
export const invoicesApi = {
  list: (params) =>
    api.get('/invoices', { params }),

  get: (id) =>
    api.get(`/invoices/${id}`),

  create: (data) =>
    api.post('/invoices', data),

  update: (id, data) =>
    api.put(`/invoices/${id}`, data),

  send: (id, options = {}) =>
    api.post(`/invoices/${id}/send`, {
      send_sms: options.send_sms ?? true,
      send_email: options.send_email ?? true,
      emails: options.emails || [],
      phones: options.phones || [],
    }),

  collectPayment: (id, method, amount, reference, notes) =>
    api.post(`/invoices/${id}/payment`, { method, amount, reference, notes }),

  sendReceipt: (id, options = {}) =>
    api.post(`/invoices/${id}/send-receipt`, {
      send_sms: options.send_sms ?? true,
      send_email: options.send_email ?? true,
      send_review_request: options.send_review_request ?? true,
      emails: options.emails || [],
      phones: options.phones || [],
    }),

  captureSignature: (id, signature_data) =>
    api.post(`/invoices/${id}/sign`, { signature: signature_data }),

  void: (id) =>
    api.post(`/invoices/${id}/void`),

  stopFollowup: (id) =>
    api.patch(`/invoices/${id}/stop-followup`),

  resetFollowup: (id) =>
    api.patch(`/invoices/${id}/reset-followup`),

  getScanpayQr: (id) =>
    api.get(`/invoices/${id}/scanpay-qr`),
};

// ─── PAYMENTS ─────────────────────────────────────────────────────────────────
export const paymentsApi = {
  list: (params) =>
    api.get('/payments', { params }),

  create: (data) =>
    api.post('/payments', {
      customer_id: data.customer_id,
      invoice_id: data.invoice_id,
      amount: data.amount,
      method: data.method,
      notes: data.notes,
      check_number: data.check_number,
    }),

  summary: (from, to) =>
    api.get('/payments/summary', { params: { from, to } }),

  scanpayQr: (invoice_id, amount) =>
    api.post('/payments/scanpay-qr', { invoice_id, amount }),

  // P2.41 #4: accepts { method: 'email'|'sms'|'both', customer_phone, customer_email } (or a bare
  // phone string for backward-compat) so the send goes to the chosen recipient(s) + channel.
  scanpayLink: (invoice_id, amount, opts = {}) =>
    api.post('/payments/scanpay-link', {
      invoice_id, amount,
      ...(typeof opts === 'string' ? { customer_phone: opts } : opts),
    }),

  scanpayStatus: (invoiceId) =>
    api.get(`/payments/scanpay-status/${invoiceId}`),
};

// ─── PRICEBOOK ────────────────────────────────────────────────────────────────
export const pricebookApi = {
  getCategories: () =>
    api.get('/pricebook/categories'),

  createCategory: (name, type, sort_order) =>
    api.post('/pricebook/categories', { name, type, sort_order }),

  updateCategory: (id, data) =>
    api.put(`/pricebook/categories/${id}`, data),

  deleteCategory: (id) =>
    api.delete(`/pricebook/categories/${id}`),

  getItems: (params) =>
    api.get('/pricebook/items', { params }),

  createItem: (data) =>
    api.post('/pricebook/items', {
      category_id: data.category_id,
      sku: data.sku,
      name: data.name,
      description: data.description,
      unit_price: data.unit_price,
      cost_price: data.cost_price,
      item_type: data.item_type,
      taxable: data.taxable,
      sort_order: data.sort_order,
    }),

  updateItem: (id, data) =>
    api.put(`/pricebook/items/${id}`, data),

  deleteItem: (id) =>
    api.delete(`/pricebook/items/${id}`),
};

// ─── NETWORK ──────────────────────────────────────────────────────────────────
export const networkApi = {
  getMyId: () =>
    api.get('/network/my-id'),

  getConnections: () =>
    api.get('/network/connections'),

  getActiveSimple: () =>
    api.get('/network/connections/active-simple'),

  getConnection: (id) =>
    api.get(`/network/connections/${id}`),

  search: (q, type) =>
    api.get('/network/search', { params: { q, type } }),

  invite: (search_value, search_type) =>
    api.post('/network/connections/invite', { search_value, search_type }),

  respond: (id, action) =>
    api.put(`/network/connections/${id}/respond`, { action }),

  pause: (id) =>
    api.put(`/network/connections/${id}/pause`),

  // QA#41: what this company lets the partner do on jobs it sends them (money / edits).
  setPartnerPermissions: (id, perms) =>
    api.put(`/network/connections/${id}/partner-permissions`, perms),

  proposeAgreement: (connection_id, sender_keeps_pct, receiver_keeps_pct, review_goes_to, notes) =>
    api.post('/network/agreements', { connection_id, sender_keeps_pct, receiver_keeps_pct, review_goes_to, notes }),

  getAgreements: (connection_id) =>
    api.get(`/network/agreements/${connection_id}`),

  respondToAgreement: (id, action, counter) =>
    api.put(`/network/agreements/${id}/respond`, { action, ...counter }),

  getConnectionReport: (id, date_from, date_to) =>
    api.get(`/network/connections/${id}/report`, { params: { date_from, date_to } }),

  sendConnectionReport: (id, date_from, date_to, recipient_email) =>
    api.post(`/network/connections/${id}/report/send`, { date_from, date_to, recipient_email }),
};

// ─── SETTINGS ─────────────────────────────────────────────────────────────────
export const settingsApi = {
  // The review request after a completed job: the same Ailot rule's switch.
  getReviewRequest: () =>
    api.get('/settings/review-request'),

  // changes: enabled, night_hold, night_from, night_until, max_age_days (null = off)
  setReviewRequest: (changes) =>
    api.put('/settings/review-request', changes),

  getReviewPlatforms: () =>
    api.get('/settings/review-platforms'),

  createReviewPlatform: (data) =>
    api.post('/settings/review-platforms', data),

  updateReviewPlatform: (id, data) =>
    api.put(`/settings/review-platforms/${id}`, data),

  deleteReviewPlatform: (id) =>
    api.delete(`/settings/review-platforms/${id}`),

  getBooking: () =>
    api.get('/settings/booking'),

  updateBooking: (data) =>
    api.put('/settings/booking', data),
};

// ─── SOURCES ──────────────────────────────────────────────────────────────────
export const sourcesApi = {
  getContacts: () =>
    api.get('/sources/contacts'),

  getMeta: () =>
    api.get('/sources/meta'),

  createContact: (data) =>
    api.post('/sources/contacts', data),

  updateContact: (id, data) =>
    api.put(`/sources/contacts/${id}`, data),

  deleteContact: (id) =>
    api.delete(`/sources/contacts/${id}`),

  getChannels: () =>
    api.get('/sources/channels'),

  createChannel: (name) =>
    api.post('/sources/channels', { name }),

  updateChannel: (id, data) =>
    api.put(`/sources/channels/${id}`, data),

  getReport: (date_from, date_to) =>
    api.get('/sources/report', { params: { date_from, date_to } }),

  exportReport: (from, to, format = 'csv') =>
    api.get('/sources/report/export', { params: { date_from: from, date_to: to, format }, responseType: 'blob' }),

  getCommissionRules: () =>
    api.get('/sources/commission-rules'),

  saveCommissionRule: (data) =>
    api.post('/sources/commission-rules', data),

  deleteCommissionRule: (id) =>
    api.delete(`/sources/commission-rules/${id}`),
};

// ─── ROSTER TECHS ─────────────────────────────────────────────────────────────
export const rosterTechsApi = {
  list: () =>
    api.get('/roster-techs'),

  create: (data) =>
    api.post('/roster-techs', {
      name: data.name,
      phone: data.phone,
      email: data.email,
      commission_pct: data.commission_pct,
      cc_fee_pct: data.cc_fee_pct,
    }),

  update: (id, data) =>
    api.put(`/roster-techs/${id}`, data),

  delete: (id) =>
    api.delete(`/roster-techs/${id}`),

  notifyTech: (job_id, tech_id, method) =>
    api.post('/roster-techs/notify-tech', { job_id, tech_id, method }),
};

// ─── MEMBERSHIPS ──────────────────────────────────────────────────────────────
export const membershipsApi = {
  getPlans: () =>
    api.get('/memberships/plans'),

  createPlan: (data) =>
    api.post('/memberships/plans', {
      name: data.name,
      description: data.description,
      frequency: data.frequency,
      price: data.price,
    }),

  updatePlan: (id, data) =>
    api.put(`/memberships/plans/${id}`, data),

  deletePlan: (id) =>
    api.delete(`/memberships/plans/${id}`),

  getCustomerMemberships: (customerId) =>
    api.get(`/memberships/customer/${customerId}`),

  assignMembership: (customerId, data) =>
    api.post(`/memberships/customer/${customerId}`, {
      plan_id: data.plan_id,
      start_date: data.start_date,
      end_date: data.end_date,
      renewal_date: data.renewal_date,
      notes: data.notes,
    }),

  updateMembership: (id, data) =>
    api.put(`/memberships/${id}`, {
      status: data.status,
      next_job_date: data.next_job_date,
      notes: data.notes,
    }),

  deleteMembership: (id) =>
    api.delete(`/memberships/${id}`),

  createNextJob: (id, description, tech_id) =>
    api.post(`/memberships/${id}/create-next-job`, { description, tech_id }),

  getDueSoon: () =>
    api.get('/memberships/due-soon'),
};

// ─── INVENTORY ────────────────────────────────────────────────────────────────
export const inventoryApi = {
  getSettings: () =>
    api.get('/inventory/settings'),

  updateSettings: (enabled) =>
    api.put('/inventory/settings', { enabled }),

  getWarehouse: () =>
    api.get('/inventory/warehouse'),

  addWarehouseItem: (pricebook_item_id, qty_on_hand, min_qty) =>
    api.post('/inventory/warehouse', { pricebook_item_id, qty_on_hand, min_qty }),

  updateWarehouseItem: (itemId, qty_on_hand, min_qty) =>
    api.put(`/inventory/warehouse/${itemId}`, { qty_on_hand, min_qty }),

  getTrucks: () =>
    api.get('/inventory/trucks'),

  createTruck: (data) =>
    api.post('/inventory/trucks', data),

  getTruckStock: (truckId) =>
    api.get(`/inventory/trucks/${truckId}/stock`),

  addTruckStockItem: (truckId, data) =>
    api.post(`/inventory/trucks/${truckId}/stock`, data),

  updateTruckStockItem: (truckId, itemId, qty_on_hand, min_qty) =>
    api.put(`/inventory/trucks/${truckId}/stock/${itemId}`, { qty_on_hand, min_qty }),

  deleteTruckStockItem: (truckId, itemId) =>
    api.delete(`/inventory/trucks/${truckId}/stock/${itemId}`),

  sendItemsToTruck: (truckId, items) =>
    api.post(`/inventory/trucks/${truckId}/send-items`, { items }),

  createRestockRequest: (truck_id, items, notes) =>
    api.post('/inventory/restock-requests', { truck_id, items, notes }),

  getRestockRequests: (status) =>
    api.get('/inventory/restock-requests', { params: { status } }),

  getTechTruck: (userId) =>
    api.get(`/inventory/tech-truck/${userId}`),
};

// ─── REPORTS ──────────────────────────────────────────────────────────────────
export const reportsApi = {
  getDashboard: (from, to) =>
    api.get('/reports/dashboard', { params: { from, to } }),

  getRevenue: (from, to, group_by = 'week') =>
    api.get('/reports/revenue', { params: { from, to, group_by } }),

  getJobs: (from, to, group_by) =>
    api.get('/reports/jobs', { params: { from, to, group_by } }),

  getSourceReport: (date_from, date_to) =>
    api.get('/sources/report', { params: { date_from, date_to } }),

  getConnectionReport: (connectionId, date_from, date_to) =>
    api.get(`/network/connections/${connectionId}/report`, { params: { date_from, date_to } }),

  getEarnings: (from, to, user_id) =>
    api.get('/reports/earnings', { params: { from, to, user_id } }),

  // Bundle 4.2 actor reports (JSON payload)
  getTechReport: (userId, { from, to }) =>
    api.get(`/reports/tech/${userId}`, { params: { from, to } }).then(r => r.data),
  getRosterReport: (rosterId, { from, to }) =>
    api.get(`/reports/roster/${rosterId}`, { params: { from, to } }).then(r => r.data),
  getSourceReportV2: (sourceId, { from, to }) =>
    api.get(`/reports/source/${sourceId}`, { params: { from, to } }).then(r => r.data),
  // David's 102: mark the source's share paid / not paid. body: { job_ids, paid } or { from, to, paid }
  settleSource: (sourceId, body) =>
    api.post(`/reports/source/${sourceId}/settle`, body).then(r => r.data),
  getSelfReport: ({ from, to }) =>
    api.get('/reports/self', { params: { from, to } }).then(r => r.data),
  getPartnerReport: (connectionId, { from, to }) =>
    api.get(`/reports/partner/${connectionId}`, { params: { from, to } }).then(r => r.data),

  // Bundle 4.4 distribution. actorType: tech|roster|source|self|partner.
  // 'self' has no actorId in the URL path.
  sendReport: (actorType, actorId, body) => {
    const path = actorType === 'self'
      ? '/reports/self/send'
      : `/reports/${actorType}/${actorId}/send`;
    return api.post(path, body).then(r => r.data);
  },

  exportRevenue: (from, to, group_by, format = 'csv') =>
    api.get('/reports/revenue/export', { params: { from, to, group_by, format }, responseType: 'blob' }),

  exportJobs: (from, to, group_by, format = 'csv') =>
    api.get('/reports/jobs/export', { params: { from, to, group_by, format }, responseType: 'blob' }),

  exportEarnings: (from, to, user_id, format = 'csv') =>
    api.get('/reports/earnings/export', { params: { from, to, user_id, format }, responseType: 'blob' }),
};

// ─── PAYROLL ────────────────────────────────────────────────────────────────
export const payrollApi = {
  // Option-1 pay run: mark all earnings in a date range paid (no period lock).
  markEarningsPaid: ({ from, to, user_id }) =>
    api.post('/payroll/earnings/mark-paid', { from, to, user_id }),

  // QA#45: per-tech pay configuration (same route Android's Tech Pay Settings uses).
  getTechSettings: (userId) =>
    api.get(`/payroll/tech-settings/${userId}`),

  updateTechSettings: (userId, data) =>
    api.put(`/payroll/tech-settings/${userId}`, data),
};

// ─── GPS ──────────────────────────────────────────────────────────────────────
export const gpsApi = {
  getLive: () =>
    api.get('/gps/live'),

  ping: (lat, lng) =>
    api.post('/gps/ping', { lat, lng }),
};

// ─── SMS ──────────────────────────────────────────────────────────────────────
export const smsApi = {
  getConversations: () =>
    api.get('/sms/conversations'),

  getMessages: (conversationId) =>
    api.get(`/sms/conversations/${conversationId}/messages`),

  sendMessage: (conversationId, message) =>
    api.post(`/sms/conversations/${conversationId}/send`, { message }),

  getCustomerMessages: (customerId) =>
    api.get(`/sms/customer/${customerId}/messages`),

  getJobMessages: (jobId) =>
    api.get(`/sms/job/${jobId}/messages`),
};

// ─── USERS ────────────────────────────────────────────────────────────────────
export const usersApi = {
  list: () =>
    api.get('/users'),

  getTechnicians: () =>
    api.get('/users/technicians'),

  get: (id) =>
    api.get(`/users/${id}`),

  create: (data) =>
    api.post('/users', {
      first_name: data.first_name,
      last_name: data.last_name,
      email: data.email,
      password: data.password,
      role: data.role,
      phone: data.phone,
    }),

  update: (id, data) =>
    api.put(`/users/${id}`, {
      first_name: data.first_name,
      last_name: data.last_name,
      email: data.email,
      role: data.role,
      phone: data.phone,
      ...(data.password ? { password: data.password } : {}),
    }),

  delete: (id) =>
    api.delete(`/users/${id}`),

  reactivate: (id) =>
    api.put(`/users/${id}/reactivate`),

  // Permission model (sections, levels, role templates) for the Team Member grid.
  getPermissionSchema: () =>
    api.get('/users/permission-schema'),
};

// ─── TIMESHEETS ───────────────────────────────────────────────────────────────
export const timesheetsApi = {
  clockIn: () =>
    api.post('/timesheets/clock-in'),

  clockOut: () =>
    api.post('/timesheets/clock-out'),

  getStatus: () =>
    api.get('/timesheets/status'),

  getReport: (start_date, end_date, user_id) =>
    api.get('/timesheets/report', { params: { start_date, end_date, user_id } }),

  exportReport: (start_date, end_date, user_id, format = 'csv') =>
    api.get('/timesheets/report', { params: { start_date, end_date, user_id, format }, responseType: 'blob' }),
};

// ─── UPLOADS ──────────────────────────────────────────────────────────────────
export const uploadsApi = {
  upload: (file, entity_type, entity_id, purpose) => {
    const form = new FormData();
    form.append('file', file);
    form.append('entity_type', entity_type);
    form.append('entity_id', entity_id);
    form.append('purpose', purpose);
    return api.post('/uploads', form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },

  getUploads: (entity_type, entity_id, purpose) =>
    api.get('/uploads', { params: { entity_type, entity_id, purpose } }),
};

// ─── COMPANY ─────────────────────────────────────────────────────────────────
export const companyApi = {
  get: () =>
    api.get('/company'),
  // QA#57: tax rates per area + labor taxable
  getTaxSettings: () => api.get('/company/tax-settings'),
  updateTaxSettings: (data) => api.put('/company/tax-settings', data),
  update: (data) =>
    api.put('/company', data),
  // P3.8 per-trade job types
  getJobTypes: () =>
    api.get('/company/job-types'),
  addJobType: (label) =>
    api.post('/company/job-types', { label }),
  updateJobType: (id, data) =>
    api.put(`/company/job-types/${id}`, data),
  deleteJobType: (id) =>
    api.delete(`/company/job-types/${id}`),
  getTrades: () =>
    api.get('/company/trades'),
  setTrades: (trades) =>
    api.put('/company/trades', { trades }),
  getCustomFields: () =>
    api.get('/company/custom-fields'),
  createCustomField: (data) =>
    api.post('/company/custom-fields', data),
  updateCustomField: (id, data) =>
    api.put(`/company/custom-fields/${id}`, data),
  deleteCustomField: (id) =>
    api.delete(`/company/custom-fields/${id}`),
  getJobyRules: () =>
    api.get('/company/joby-rules'),
  updateJobyRule: (id, data) =>
    api.put(`/company/joby-rules/${id}`, data),
  // QA#22: rule editor
  createJobyRule: (data) =>
    api.post('/company/joby-rules', data),
  deleteJobyRule: (id) =>
    api.delete(`/company/joby-rules/${id}`),
  uploadLogo: (formData) =>
    api.post('/company/logo', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  // P3.10 Tier 1 — branded email alias in the shared <slug>@ultimatepro.pro namespace.
  getEmailAlias: () =>
    api.get('/company/email-alias'),
  checkEmailAlias: (slug) =>
    api.get('/company/email-alias/check', { params: { slug } }),
  setEmailAlias: (slug) =>
    api.put('/company/email-alias', { slug }),
  deleteEmailAlias: () =>
    api.delete('/company/email-alias'),
  // P3.10 Tier 2 — verify the company's OWN existing email as the sending identity (BYO).
  getSenderEmail: () =>
    api.get('/company/sender-email'),
  setSenderEmail: (email, name) =>
    api.post('/company/sender-email', name ? { email, name } : { email }),
  getSenderEmailStatus: () =>
    api.get('/company/sender-email/status'),
  deleteSenderEmail: () =>
    api.delete('/company/sender-email'),
  // P3.5 — self-serve dedicated phone number (Twilio). Search → select → platform-approved purchase.
  getPhoneProvisioning: () =>
    api.get('/provisioning/phone'),
  createPhoneSubaccount: () =>
    api.post('/provisioning/phone/subaccount'),
  searchPhoneNumbers: (area_code) =>
    api.get('/provisioning/phone/search', { params: { area_code } }),
  selectPhoneNumber: (phone_number) =>
    api.post('/provisioning/phone/select', { phone_number }),
  resetPhoneSelection: () =>
    api.delete('/provisioning/phone/select'),
  getPhoneUsage: () =>
    api.get('/provisioning/phone/usage'),
  // "Turn on texting" (David 2026-12-18): body { path, details, use_cases }; Submit needs both ticks.
  getTextingRegistration: () =>
    api.get('/texting-registration'),
  saveTextingRegistration: (body) =>
    api.put('/texting-registration', body),
  submitTextingRegistration: ({ approve_pages, accept_cost }) =>
    api.post('/texting-registration/submit', { approve_pages, accept_cost }),
  resendTextingOtp: () =>
    api.post('/texting-registration/resend-otp'),
};

// ─── NOTIFICATIONS ───────────────────────────────────────────────────────────
export const notificationsApi = {
  list: (unread_only) =>
    api.get('/notifications', { params: unread_only ? { unread_only: true } : {} }),

  getUnreadCount: () =>
    api.get('/notifications/unread-count'),

  markRead: (id) =>
    api.put(`/notifications/${id}/read`),

  markAllRead: () =>
    api.put('/notifications/read-all'),

  delete: (id) =>
    api.delete(`/notifications/${id}`),
};

// ─── LEADS ───────────────────────────────────────────────────────────────────
export const leadsApi = {
  list: (params) =>
    api.get('/leads', { params }),
  create: (data) =>
    api.post('/leads', data),
  get: (id) =>
    api.get(`/leads/${id}`),
  update: (id, data) =>
    api.put(`/leads/${id}`, data),
  delete: (id) =>
    api.delete(`/leads/${id}`),
};

// ─── SCHEDULES ───────────────────────────────────────────────────────────────
export const schedulesApi = {
  list: (params) =>
    api.get('/schedules', { params }),
  create: (data) =>
    api.post('/schedules', data),
  update: (id, data) =>
    api.put(`/schedules/${id}`, data),
  delete: (id) =>
    api.delete(`/schedules/${id}`),
};

// ─── QUICKBOOKS ───────────────────────────────────────────────────────────────
export const quickbooksApi = {
  getStatus: () =>
    api.get('/integrations/quickbooks/status'),

  getConnectUrl: () =>
    api.get('/integrations/quickbooks/connect'),

  syncCustomers: () =>
    api.post('/integrations/quickbooks/sync/customers'),

  syncInvoices: () =>
    api.post('/integrations/quickbooks/sync/invoices'),

  syncPayments: () =>
    api.post('/integrations/quickbooks/sync/payments'),

  syncAll: () =>
    api.post('/integrations/quickbooks/sync/all'),

  updateSettings: (data) =>
    api.put('/integrations/quickbooks/settings', data),

  disconnect: () =>
    api.delete('/integrations/quickbooks/disconnect'),
};

// ─── IMPORT ───────────────────────────────────────────────────────────────────
export const importApi = {
  preview: (file, type) => {
    const form = new FormData();
    form.append('file', file);
    form.append('type', type);
    return api.post('/import/preview', form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },

  execute: (data) =>
    api.post('/import/execute', {
      type: data.type,
      fileData: data.fileData,
      fileName: data.fileName,
      mappings: data.mappings,
      duplicateAction: data.duplicateAction,
      categoryAssignments: data.categoryAssignments || {},
      categoryGuesses: data.categoryGuesses || {},
    }),
};

// David's 63 (2026-12-13): a Good/Better/Best estimate that is not picked yet has no single
// total: show each option's own total ("Good $1,000 · Better $1,500 · Best $2,000").
export function estimateTotalText(est) {
  const gbb = est && ['gbb', 'good_better_best', 'tiers'].includes(est.presentation_mode) && !est.selected_tier_id;
  const tiers = Array.isArray(est?.tier_totals) ? est.tier_totals : [];
  if (gbb && tiers.length) return tiers.map(t => `${t.label} ${formatMoney(t.total)}`).join(' · ');
  return formatMoney(est?.total);
}
