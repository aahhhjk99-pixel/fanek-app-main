/* FANEK Web Push Service Worker */
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (_) {
    payload = event.data ? { body: event.data.text() } : {};
  }
  if (!payload || typeof payload !== 'object') payload = {};
  const scopeUrl = new URL(self.registration.scope);
  const title = payload.title || 'إشعار جديد من فنيك';
  const notificationId = payload.notificationId || `fanek-${Date.now()}`;
  const notificationData = payload.data && typeof payload.data === 'object' ? payload.data : {};
  const options = {
    body: payload.body || 'لديك إشعار جديد',
    icon: new URL('assets/images/icon.png', scopeUrl).href,
    badge: new URL('assets/images/favicon.png', scopeUrl).href,
    dir: 'rtl',
    lang: 'ar',
    tag: notificationId,
    renotify: true,
    silent: false,
    vibrate: [200, 100, 200],
    requireInteraction: true,
    timestamp: Date.now(),
    data: { ...notificationData, notificationId },
    actions: [{ action: 'open', title: 'فتح الإشعار' }],
  };
  event.waitUntil(Promise.all([
    self.registration.showNotification(title, options),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      clients.forEach((client) => client.postMessage({ type: 'fanek-push', title, body: options.body }));
    }),
  ]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const orderId = data.orderId || data.order_id;
  const basePath = self.location.pathname.replace(/\/sw\.js$/, '');
  const target = orderId
    ? `${basePath}/order/${encodeURIComponent(orderId)}`
    : `${basePath}/notifications`;
  const absoluteUrl = new URL(target, self.location.origin).href;
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const basePath = new URL(self.registration.scope).pathname;
    const appClient = clients.find((client) => client.url.startsWith(new URL(basePath, self.location.origin).href));
    if (appClient && 'focus' in appClient) {
      await appClient.focus();
      if ('navigate' in appClient) {
        try {
          await appClient.navigate(absoluteUrl);
          return;
        } catch (_) {
          // Open a fresh app window below if the existing client cannot navigate.
        }
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(absoluteUrl);
  })());
});
