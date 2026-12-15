/* FANEK PWA Service Worker — offline shell + web push */
const CACHE_VERSION = 'fanek-pwa-v8';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key)));
      await self.clients.claim();
    })()
  );
});

function isNavigationRequest(request) {
  return request.mode === 'navigate' || (request.method === 'GET' && request.headers.get('accept')?.includes('text/html'));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // لا نخزّن طلبات API أو Supabase
  if (url.hostname.includes('supabase') || url.pathname.includes('/functions/v1/')) return;

  if (isNavigationRequest(request)) {
    event.respondWith(
      (async () => {
        try {
          const network = await fetch(request);
          const cache = await caches.open(CACHE_VERSION);
          cache.put('./index.html', network.clone()).catch(() => undefined);
          return network;
        } catch {
          const cached = await caches.match('./index.html');
          return cached || new Response('غير متصل', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
        }
      })()
    );
    return;
  }

  // أصول ثابتة: كاش أولاً ثم الشبكة
  if (url.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        try {
          const network = await fetch(request);
          if (network.ok) {
            const cache = await caches.open(CACHE_VERSION);
            cache.put(request, network.clone()).catch(() => undefined);
          }
          return network;
        } catch {
          return cached || Response.error();
        }
      })()
    );
  }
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
    icon: new URL('icons/icon-192.png', scopeUrl).href,
    badge: new URL('icons/favicon.png', scopeUrl).href,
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
  const fallbackOptions = {
    body: options.body,
    icon: options.icon,
    badge: options.badge,
    dir: options.dir,
    lang: options.lang,
    tag: options.tag,
    renotify: true,
    data: options.data,
  };
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options).catch(() =>
        self.registration.showNotification(title, fallbackOptions)
      ),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => {
          try {
            client.postMessage({ type: 'fanek-push', title, body: options.body, data: options.data });
          } catch (_) {}
        });
      }),
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const orderId = data.orderId || data.order_id;
  const screen = data.screen;
  const scopeUrl = new URL(self.registration.scope);
  let target = scopeUrl.pathname;
  if (orderId) target = `${scopeUrl.pathname.replace(/\/$/, '')}/order/${orderId}`;
  else if (screen === 'wallet') target = `${scopeUrl.pathname.replace(/\/$/, '')}/wallet`;
  else if (screen === 'notifications' || true) target = `${scopeUrl.pathname.replace(/\/$/, '')}/notifications`;
  const absoluteUrl = new URL(target, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const basePath = new URL(self.registration.scope).pathname;
      const appClient = clients.find((client) => client.url.startsWith(new URL(basePath, self.location.origin).href));
      if (appClient && 'focus' in appClient) {
        await appClient.focus();
        if ('navigate' in appClient) {
          try {
            await appClient.navigate(absoluteUrl);
            return;
          } catch (_) {}
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(absoluteUrl);
    })()
  );
});
