import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';

// Public key only. The VAPID private key is never shipped to the client.
export const WEB_PUSH_VAPID_PUBLIC_KEY =
  process.env.EXPO_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY ||
  'BE56lgbrU8Hqjw3WtXny0PNDTkMhMAfCiC0oyiBhGtWYl5c5XS9I3tEmI4vkvUul6ihk9ulKfP0JYf-PTU0I8QY';

function getWebBasePath(): string {
  if (typeof window === 'undefined') return '';
  return window.location.pathname.startsWith('/fanek-app-main') ? '/fanek-app-main' : '';
}

export function isServiceWorkerSupported(): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined' && 'serviceWorker' in navigator;
}

export function isWebPushSupported(): boolean {
  return isServiceWorkerSupported() && 'PushManager' in window && 'Notification' in window;
}

function urlBase64ToUint8Array(value: string): Uint8Array {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

export async function registerWebServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  // تسجيل SW للتثبيت والعمل دون اتصال — لا يشترط دعم Push
  if (!isServiceWorkerSupported()) return null;
  try {
    const basePath = getWebBasePath();
    const registration = await navigator.serviceWorker.register(`${basePath}/sw.js`, {
      scope: `${basePath}/` || '/',
      updateViaCache: 'none',
    });
    await registration.update().catch(() => undefined);
    return await navigator.serviceWorker.ready;
  } catch (error) {
    console.warn('PWA: تعذر تسجيل Service Worker', error);
    return null;
  }
}

export async function getWebPushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  const registration = await registerWebServiceWorker();
  return registration?.pushManager.getSubscription() ?? null;
}

export async function enableWebPush(userId: string): Promise<{ ok: boolean; reason?: string }> {
  if (!userId) return { ok: false, reason: 'missing_user' };
  if (!isWebPushSupported()) return { ok: false, reason: 'unsupported' };
  if (!WEB_PUSH_VAPID_PUBLIC_KEY) return { ok: false, reason: 'missing_public_key' };

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, reason: permission };

  const registration = await registerWebServiceWorker();
  if (!registration) return { ok: false, reason: 'service_worker' };

  const applicationServerKey = urlBase64ToUint8Array(WEB_PUSH_VAPID_PUBLIC_KEY);
  const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
  });
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) {
    return { ok: false, reason: 'invalid_subscription' };
  }

  const { error } = await supabase.from('web_push_subscriptions').upsert({
    user_id: userId,
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    user_agent: navigator.userAgent,
  }, { onConflict: 'user_id,endpoint' });
  if (error) {
    console.error('Web Push: فشل حفظ الاشتراك', error.message);
    return { ok: false, reason: 'database' };
  }
  return { ok: true };
}

/** Replaces the browser subscription so a stale endpoint from another device cannot be reused. */
export async function refreshWebPush(userId: string): Promise<{ ok: boolean; reason?: string }> {
  if (!userId || !isWebPushSupported()) return { ok: false, reason: 'unsupported' };
  const registration = await registerWebServiceWorker();
  const current = await registration?.pushManager.getSubscription();
  if (current) {
    const endpoint = current.endpoint;
    await supabase.from('web_push_subscriptions').delete().eq('user_id', userId).eq('endpoint', endpoint);
    await current.unsubscribe().catch(() => false);
  }
  return enableWebPush(userId);
}

export async function disableWebPush(userId: string): Promise<{ ok: boolean; reason?: string }> {
  if (!userId || !isWebPushSupported()) return { ok: false, reason: 'unsupported' };
  const subscription = await getWebPushSubscription();
  if (!subscription) return { ok: true };
  const endpoint = subscription.endpoint;
  const { error } = await supabase.from('web_push_subscriptions')
    .delete().eq('user_id', userId).eq('endpoint', endpoint);
  if (error) return { ok: false, reason: 'database' };
  await subscription.unsubscribe();
  return { ok: true };
}

export async function hasWebPushSubscription(): Promise<boolean> {
  return Boolean(await getWebPushSubscription());
}
