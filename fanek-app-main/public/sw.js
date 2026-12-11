/* FANEK Web Push Service Worker */
self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (_) {}
  const title = payload.title || 'فنّيك';
  const options = {
    body: payload.body || 'لديك إشعار جديد',
    icon: '/assets/images/icon.png',
    badge: '/assets/images/favicon.png',
    dir: 'rtl',
    lang: 'ar',
    tag: payload.notificationId || 'fanek-notification',
    renotify: true,
    data: payload.data || {},
  };
  event.waitUntil(self.registration.showNotification(title, options));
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
    for (const client of clients) {
      if ('focus' in client) {
        await client.focus();
        if ('navigate' in client) await client.navigate(absoluteUrl);
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(absoluteUrl);
  })());
});
