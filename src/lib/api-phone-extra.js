// Phone features that Android has and web lacked (Android ui/phone/PhoneScreens.kt,
// data/api/ApiService.kt). Same axios instance as lib/api.js, same server routes
// (backend/routes/phone.js).
//
// WARNING: sendSecondChanceSms, activateCallSecure and sendSms send REAL texts through
// Twilio. Callers must show a confirm step first.
import { format } from 'date-fns';
import api from './api';

// Pull a readable message out of an axios error. The server uses { error } (httpError)
// and some routes use { message }.
export const phoneErrorMessage = (err, fallback = 'Something went wrong') =>
  err?.response?.data?.error || err?.response?.data?.message || err?.message || fallback;

export const phoneExtraApi = {
  // GET /phone/calls -> { calls, total, page }
  getCallLogs: (params = {}) =>
    api.get('/phone/calls', { params: { page: 1, limit: 50, ...params } }),

  // GET /phone/numbers -> bare array of phone_numbers rows
  getPhoneNumbers: () =>
    api.get('/phone/numbers'),

  // GET /phone/csr-stats -> { stats: [...], from, to }. Server: owner/admin/manager only.
  getCsrStats: (from, to) =>
    api.get('/phone/csr-stats', { params: { ...(from ? { from } : {}), ...(to ? { to } : {}) } }),

  // GET /phone/live-queue -> { active_calls, agents, stats: { calls_ringing, calls_active, avg_wait_sec } }
  getLiveQueue: () =>
    api.get('/phone/live-queue'),

  // GET /phone/second-chance?status= -> { leads, stats: { new_count, called_count, booked_count, lost_count }, page }
  getSecondChanceLeads: (status = 'new', page = 1) =>
    api.get('/phone/second-chance', { params: { status, page } }),

  // PUT /phone/second-chance/:id  body { status?, notes?, assigned_to?, follow_up_at? }
  updateSecondChanceLead: (id, data) =>
    api.put(`/phone/second-chance/${id}`, data),

  // POST /phone/second-chance/:id/sms  (SENDS A REAL TEXT to lead.from_number; needs jobs:full)
  sendSecondChanceSms: (id) =>
    api.post(`/phone/second-chance/${id}/sms`),

  // POST /phone/mask  body { job_id }  (SENDS REAL TEXTS to the tech AND the customer)
  activateCallSecure: (jobId) =>
    api.post('/phone/mask', { job_id: jobId }),

  // POST /phone/sms/send  body { to, body, customer_id? }  (SENDS A REAL TEXT; needs jobs:full)
  sendSms: (to, body, customerId) =>
    api.post('/phone/sms/send', { to, body, ...(customerId ? { customer_id: customerId } : {}) }),
};

// Server COUNT()/ROUND() columns arrive as strings; coerce safely.
export const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// Android formatDuration: "3m 12s" or "45s".
export const formatDuration = (seconds) => {
  const s = Math.max(0, Math.round(num(seconds) || 0));
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
};

// Second Chance stats from GET /phone/second-chance: { new_count, called_count, booked_count, lost_count }.
export function secondChanceSummary(stats) {
  const s = stats || {};
  const newCount = num(s.new_count) || 0;
  const called = num(s.called_count) || 0;
  const booked = num(s.booked_count) || 0;
  const lost = num(s.lost_count) || 0;
  const total = newCount + called + booked + lost;
  const recovery = total > 0 ? (booked / total) * 100 : null;
  return { newCount, called, booked, lost, total, recovery };
}

// Local date/time for list rows: today shows the time, older rows show the date too.
export function formatWhen(ts) {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return format(d, 'h:mm a');
    return format(d, d.getFullYear() === now.getFullYear() ? 'MMM d, h:mm a' : 'MMM d, yyyy');
  } catch { return ''; }
}

// Opens the device dialer (Android ACTION_DIAL). No server call.
export function dial(number) {
  if (number) window.location.href = `tel:${number}`;
}

export default phoneExtraApi;
