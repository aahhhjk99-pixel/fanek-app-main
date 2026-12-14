import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { supabase } from '@/lib/supabase';

/** إظهار الإشعار في مركز النظام وكـ Heads-up حتى أثناء استخدام التطبيق. */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export const PUSH_CHANNELS = {
  orders: 'fanek-orders-v2',
  general: 'fanek-general-v2',
  admin: 'fanek-admin-v2',
} as const;

async function ensureAndroidChannels() {
  if (Platform.OS !== 'android') return;

  await Notifications.setNotificationChannelAsync(PUSH_CHANNELS.orders, {
    name: 'طلبات فنّيك',
    description: 'طلبات جديدة وتحديثات الحالة',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 150, 250],
    sound: 'default',
    enableVibrate: true,
    showBadge: true,
  });

  await Notifications.setNotificationChannelAsync(PUSH_CHANNELS.admin, {
    name: 'رسائل الإدارة',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
  });

  await Notifications.setNotificationChannelAsync(PUSH_CHANNELS.general, {
    name: 'إشعارات عامة',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
  });
}

function getExpoProjectId(): string | undefined {
  return (
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
    Constants.expoConfig?.extra?.eas?.projectId ||
    Constants.easConfig?.projectId ||
    '246c77d4-7d1a-4289-89ef-a3793e79d81c'
  );
}

/**
 * تسجيل الجهاز وحفظ Expo Push Token على بروفايل المستخدم.
 * يعمل على جهاز حقيقي فقط (ليس محاكي بدون خدمات جوجل).
 */
export async function registerForPushNotificationsAsync(userId: string): Promise<string | null> {
  if (!userId) return null;
  if (!Device.isDevice) {
    console.log('Push: يتطلب جهازاً حقيقياً');
    return null;
  }

  try {
    await ensureAndroidChannels();

    const { status: existing } = await Notifications.getPermissionsAsync();
    let status = existing;
    if (existing !== 'granted') {
      const req = await Notifications.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
        },
      });
      status = req.status;
    }
    if (status !== 'granted') {
      console.log('Push: الإذن مرفوض');
      return null;
    }

    const projectId = getExpoProjectId();
    const tokenData = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const token = tokenData.data;
    if (!token) return null;

    const { error } = await supabase
      .from('profiles')
      .update({ push_token: token })
      .eq('id', userId);

    if (error) {
      console.error('Push: فشل حفظ التوكن', error.message);
      return null;
    }
    const { error: deviceError } = await supabase.from('push_tokens').upsert({
      user_id: userId,
      token,
      platform: Platform.OS,
      last_seen_at: new Date().toISOString(),
      enabled: true,
    }, { onConflict: 'user_id,token' });
    if (deviceError) {
      console.error('Push: فشل حفظ جهاز الإشعارات', deviceError.message);
      return null;
    }
    return token;
  } catch (err) {
    console.error('Push registration error:', err);
    return null;
  }
}

export function getOrderIdFromNotificationData(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const orderId = d.orderId ?? d.order_id;
  return typeof orderId === 'string' && orderId.length > 0 ? orderId : null;
}

export type ExpoPushMessage = {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default' | null;
  channelId?: string;
  priority?: 'default' | 'normal' | 'high';
  badge?: number;
};

/**
 * إرسال دفعة عبر Expo Push API (من الأدمن أو Edge Function).
 * لا يحتاج سرّاً لإرسال لتوكنات Expo؛ حدّ المعدّل من جهة Expo.
 */
export async function sendExpoPushAsync(messages: ExpoPushMessage[]): Promise<{ ok: boolean; details?: unknown }> {
  if (!messages.length) return { ok: true };

  const chunks: ExpoPushMessage[][] = [];
  for (let i = 0; i < messages.length; i += 100) {
    chunks.push(messages.slice(i, i + 100));
  }

  const results: unknown[] = [];
  for (const chunk of chunks) {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(chunk),
    });
    const json = await res.json().catch(() => ({}));
    results.push(json);
    if (!res.ok) {
      return { ok: false, details: results };
    }
  }
  return { ok: true, details: results };
}

/** بناء رسائل Push لمستهدفين حسب الدور */
export async function buildPushForRoles(params: {
  title: string;
  body: string;
  target: 'all' | 'customers' | 'technicians';
  data?: Record<string, unknown>;
  channelId?: string;
}): Promise<ExpoPushMessage[]> {
  let query = supabase
    .from('profiles')
    .select('id, push_token, role')
    .not('push_token', 'is', null);

  if (params.target === 'customers') {
    query = query.eq('role', 'customer');
  } else if (params.target === 'technicians') {
    query = query.eq('role', 'technician');
  } else {
    query = query.in('role', ['customer', 'technician']);
  }

  const { data, error } = await query;
  if (error || !data) return [];

  const seen = new Set<string>();
  const messages: ExpoPushMessage[] = [];
  for (const row of data) {
    const token = row.push_token as string | null;
    if (!token || seen.has(token)) continue;
    if (!token.startsWith('ExponentPushToken') && !token.startsWith('ExpoPushToken')) continue;
    seen.add(token);
    messages.push({
      to: token,
      title: params.title,
      body: params.body,
      sound: 'default',
      priority: 'high',
      channelId: params.channelId || PUSH_CHANNELS.admin,
      data: { ...(params.data || {}), type: 'admin_broadcast' },
    });
  }
  return messages;
}

/** إشعار محلي فوري (اختبار أو تنبيه داخل التطبيق) */
export async function presentLocalNotification(title: string, body: string, data?: Record<string, unknown>) {
  await ensureAndroidChannels();
  await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      data: data || {},
      sound: true,
      ...(Platform.OS === 'android' ? { channelId: PUSH_CHANNELS.orders } : {}),
    },
    trigger: null,
  });
}
