/* QA#146: background web pushes. Config comes from the registration URL (?apiKey=...),
   because a service worker cannot read the app's build-time env vars. */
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

// Pushes with a notification block are shown by Firebase itself and open fcmOptions.link on click.
// Data-only pushes are shown here.
messaging.onBackgroundMessage(payload => {
  if (payload.notification) return;
  const d = payload.data || {};
  self.registration.showNotification(d.title || 'UltimatePro', {
    body: d.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { link: d.job_id ? `/jobs/${d.job_id}` : d.conversation_id ? `/phone/thread/${d.conversation_id}` : '/notifications' },
  });
});

self.addEventListener('notificationclick', event => {
  const link = event.notification?.data?.link || event.notification?.data?.FCM_MSG?.notification?.click_action;
  if (!link) return;
  event.notification.close();
  event.waitUntil((async () => {
    const all = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const url = new URL(link, self.location.origin).href;
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin && 'navigate' in c) { await c.focus(); return c.navigate(url); }
    }
    return clients.openWindow(url);
  })());
});
