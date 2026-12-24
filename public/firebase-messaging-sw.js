/* QA#146: background web pushes. Config comes from the registration URL (?apiKey=...),
   because a service worker cannot read the app's build-time env vars.
   2026-12-24, one login in several companies: alerts carry the company (name, logo) and open the
   job in that company; a job offer has Accept and Decline on the alert itself. */
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js');

const params = new URL(self.location.href).searchParams;
firebase.initializeApp({
  apiKey: params.get('apiKey'),
  appId: params.get('appId'),
  projectId: params.get('projectId'),
  messagingSenderId: params.get('messagingSenderId'),
});
const messaging = firebase.messaging();
const API = params.get('api');

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// Same colors and initials as components/CompanyLogo.jsx.
const COLORS = ['#1565C0', '#2E7D32', '#C62828', '#6A1B9A', '#B45309', '#00838F', '#AD1457', '#5D4037'];
async function initialsIcon(name) {
  try {
    const w = String(name).trim().split(/\s+/).filter(p => /^[\p{L}\p{N}]/u.test(p));
    const text = ((w[0]?.[0] || '?') + (w.length > 1 ? w[1][0] : '')).toUpperCase();
    let h = 0;
    for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const c = new OffscreenCanvas(192, 192), g = c.getContext('2d');
    g.fillStyle = COLORS[h % COLORS.length];
    g.beginPath(); g.arc(96, 96, 96, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.font = '600 80px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 96, 102);
    const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return `data:image/png;base64,${btoa(s)}`;
  } catch { return '/icon-192.png'; }
}
const iconFor = (d) => (d.company_logo ? d.company_logo : d.company_name ? initialsIcon(d.company_name) : '/icon-192.png');

function linkFor(d) {
  if (d.link) { const u = new URL(d.link); return u.pathname + u.search; }     // this site, whatever address the server knows
  return d.job_id ? `/jobs/${d.job_id}` : d.conversation_id ? `/phone/thread/${d.conversation_id}` : '/notifications';
}

// Pushes with a notification block are shown by Firebase itself and open fcmOptions.link on click.
// Data-only pushes are shown here.
messaging.onBackgroundMessage(async payload => {
  if (payload.notification) return;
  const d = payload.data || {};
  const offer = d.offer_token && API;
  await self.registration.showNotification(d.title || 'UltimatePro', {
    body: d.body || '',
    icon: await iconFor(d),
    badge: '/icon-192.png',
    tag: d.offer_id ? `offer-${d.offer_id}` : undefined,
    requireInteraction: !!offer,
    actions: offer ? [{ action: 'accept', title: 'Accept' }, { action: 'reject', title: 'Decline' }] : [],
    data: { ...d, link: linkFor(d) },
  });
});

const ANSWERED = {
  accepted: 'Job accepted', rejected: 'Job declined', expired: 'This offer timed out', cancelled: 'The office closed this offer',
  taken: 'Someone else took this job', failed: 'This offer is closed',
};
// Answered right here, in the company of the offer, without opening or switching the app.
async function answer(d, action) {
  let text;
  try {
    const r = await fetch(`${API}/offer-answer/${d.offer_token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
    const j = await r.json().catch(() => ({}));
    text = r.ok ? ANSWERED[j.state] || 'Answer sent' : j.error || 'Could not answer. Open the app to try again.';
  } catch { text = 'No connection. Open the app to answer.'; }
  await self.registration.showNotification(d.company_name ? `${d.company_name}: ${text}` : text, {
    body: d.body || '', icon: await iconFor(d), badge: '/icon-192.png', tag: `offer-${d.offer_id}`, data: { link: d.link },
  });
}

// Give the open page the link: it knows about typed, unsaved work and asks first. A page that does
// not answer (older version, or signed out) is moved to the link as before.
function handToPage(client, link) {
  return new Promise(resolve => {
    const ch = new MessageChannel();
    const t = setTimeout(() => resolve(false), 1500);
    ch.port1.onmessage = () => { clearTimeout(t); resolve(true); };
    client.postMessage({ type: 'up-open', link }, [ch.port2]);
  });
}

self.addEventListener('notificationclick', event => {
  const d = event.notification?.data || {};
  if (event.action && d.offer_token) {
    event.notification.close();
    event.waitUntil(answer(d, event.action));
    return;
  }
  const link = d.link || d.FCM_MSG?.notification?.click_action;
  if (!link) return;
  event.notification.close();
  event.waitUntil((async () => {
    const all = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const url = new URL(link, self.location.origin).href;
    for (const c of all) {
      if (new URL(c.url).origin !== self.location.origin) continue;
      await c.focus().catch(() => {});
      if (await handToPage(c, url)) return undefined;
      if ('navigate' in c) return c.navigate(url).catch(() => clients.openWindow(url));
    }
    return clients.openWindow(url);
  })());
});
