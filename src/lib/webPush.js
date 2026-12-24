// QA#146: browser push for the web app (Firebase Cloud Messaging).
// The backend sends to every token in fcm_tokens for a person, so a browser token sits next to
// the phone's. Keys are build-time env vars; without them the switch says push is not set up.
import { initializeApp, getApps } from 'firebase/app';
import { getMessaging, getToken, deleteToken, onMessage, isSupported } from 'firebase/messaging';
import api from './api';

const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'ultimatecrm-a9e32',
  messagingSenderId: import.meta.env.VITE_FIREBASE_SENDER_ID || '371541583417',
};
// Optional: without our own web push key, Firebase uses its built-in default key.
const VAPID = import.meta.env.VITE_FIREBASE_VAPID_KEY;
const ON_KEY = 'up_web_push_token';

export const pushConfigured = !!(cfg.apiKey && cfg.appId);

export function isIos() {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
export function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

// 'unsupported' | 'needs-home-screen' | 'not-configured' | 'blocked' | 'off' | 'on'
export async function pushState() {
  if (isIos() && !isStandalone()) return 'needs-home-screen';
  const ok = typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator && (await isSupported().catch(() => false));
  if (!ok) return 'unsupported';
  if (!pushConfigured) return 'not-configured';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && localStorage.getItem(ON_KEY) ? 'on' : 'off';
}

function messaging() {
  const app = getApps()[0] || initializeApp(cfg);
  return getMessaging(app);
}

async function swRegistration() {
  const q = new URLSearchParams({ api: api.defaults.baseURL, apiKey: cfg.apiKey, appId: cfg.appId, projectId: cfg.projectId, messagingSenderId: cfg.messagingSenderId });
  return navigator.serviceWorker.register(`/firebase-messaging-sw.js?${q}`, { scope: '/firebase-cloud-messaging-push-scope' });
}

async function fetchToken() {
  const reg = await swRegistration();
  return getToken(messaging(), VAPID ? { vapidKey: VAPID, serviceWorkerRegistration: reg } : { serviceWorkerRegistration: reg });
}

async function saveToken(token) {
  await api.post('/notifications/fcm-token', { token, device_info: `web: ${navigator.userAgent.slice(0, 180)}`, data_only: true });
  localStorage.setItem(ON_KEY, token);
}

export async function enablePush() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'blocked' : 'off';
  const token = await fetchToken();
  if (!token) throw new Error('No push token');
  await saveToken(token);
  return 'on';
}

export async function disablePush() {
  const token = localStorage.getItem(ON_KEY);
  localStorage.removeItem(ON_KEY);
  if (token) await api.delete('/notifications/fcm-token', { data: { token } }).catch(() => {});
  if (pushConfigured) await deleteToken(messaging()).catch(() => {});
  return 'off';
}

// On app load: tokens rotate, so a browser that has push on re-sends its current token.
// Pushes that arrive while the tab is open call onForeground instead of the system tray.
export async function startPush(onForeground) {
  if ((await pushState()) !== 'on') return () => {};
  try {
    const token = await fetchToken();
    // Every load: the device belongs to the company and sign-in that are open now.
    if (token) await saveToken(token);
  } catch { /* keep the old token; the backend drops dead ones */ }
  return onMessage(messaging(), p => onForeground?.(p));
}
