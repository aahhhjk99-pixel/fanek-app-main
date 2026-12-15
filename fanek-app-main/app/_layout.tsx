import { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import Head from 'expo-router/head';
import { StatusBar } from 'expo-status-bar';
import { useFrameworkReady } from '@/hooks/useFrameworkReady';
import { AuthProvider } from '@/lib/auth';
import { ThemeProvider, useTheme } from '@/lib/theme-context';
import { ToastProvider } from '@/lib/toast';
import { I18nManager, ActivityIndicator, View, Platform } from 'react-native';
import { useFonts } from 'expo-font';
import {
  Cairo_400Regular,
  Cairo_500Medium,
  Cairo_600SemiBold,
  Cairo_700Bold,
} from '@expo-google-fonts/cairo';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { supabase } from '@/lib/supabase';
import { registerForPushNotificationsAsync } from '@/lib/notifications';
import { registerWebServiceWorker, enableWebPush, refreshWebPush, isWebPushSupported } from '@/lib/webPush';
import { InstallPWA } from '@/components/InstallPWA';

// تفعيل اتجاه اللغة العربية
try {
  if (!I18nManager.isRTL) {
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(true);
  }
} catch (e) {
  console.log('RTL Error:', e);
}

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootStatusBar() {
  const { mode } = useTheme();
  return <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />;
}

export default function RootLayout() {
  useFrameworkReady();
  const router = useRouter();

  const [fontsLoaded, fontError] = useFonts({
    'Cairo-Regular': Cairo_400Regular,
    'Cairo-Medium': Cairo_500Medium,
    'Cairo-SemiBold': Cairo_600SemiBold,
    'Cairo-Bold': Cairo_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  // تسجيل Service Worker فقط؛ طلب إذن الإشعارات يتم من زر واضح داخل الحساب.
  useEffect(() => {
    if (Platform.OS === 'web') {
      registerWebServiceWorker().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const basePath = window.location.pathname.startsWith('/fanek-app-main') ? '/fanek-app-main' : '';
    const audio = new Audio(`${basePath}/sounds/fanek-notification.wav`);
    audio.preload = 'auto';
    const onPushMessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type !== 'fanek-push') return;
      audio.currentTime = 0;
      audio.play().catch(() => {});
    };
    navigator.serviceWorker.addEventListener('message', onPushMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onPushMessage);
  }, []);

  useEffect(() => {
    const routeFromData = (data: Record<string, unknown> | undefined) => {
      const nested = data?.data && typeof data.data === 'object'
        ? data.data as Record<string, unknown>
        : undefined;
      const orderId = data?.orderId ?? data?.order_id ?? nested?.orderId ?? nested?.order_id;
      const notifType = String(data?.type || nested?.type || '').toLowerCase();
      if (typeof orderId === 'string' && orderId) {
        router.push(`/order/${orderId}` as any);
        return;
      }
      if (notifType.includes('wallet') || notifType.includes('recharge')) {
        router.push('/wallet' as any);
        return;
      }
      if (notifType.includes('review') || notifType.includes('rating')) {
        router.push('/my-reviews' as any);
        return;
      }
      const screen = data?.screen;
      if (screen === 'wallet') {
        router.push('/wallet' as any);
        return;
      }
      router.push('/notifications' as any);
    };

    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      routeFromData(response.notification.request.content.data as Record<string, unknown> | undefined);
    });

    // عند وصول إشعار والتطبيق مفتوح: يمكن لاحقاً إظهار Toast؛ التنقل عند الضغط فقط
    const receiveSub = Notifications.addNotificationReceivedListener(() => {
      // الإشعار يظهر تلقائياً عبر setNotificationHandler
    });

    // إذا فُتح التطبيق من إشعار بارد
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) {
        routeFromData(response.notification.request.content.data as Record<string, unknown> | undefined);
      }
    }).catch(() => {});

    return () => {
      responseSub.remove();
      receiveSub.remove();
    };
  }, [router]);

  // تسجيل الإشعارات بطريقة آمنة لا تسبب شاشة بيضاء في حال الفشل
  useEffect(() => {
    let listener: any;
    let pushTokenListener: Notifications.EventSubscription | undefined;

    const setupNotifications = async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (data?.user?.id && Platform.OS === 'web') {
          // لا نطلب الإذن تلقائياً خارج تفاعل المستخدم، لكن نعيد مزامنة
          // الاشتراك الموجود حتى يستمر الإشعار بعد إغلاق المتصفح.
          if (isWebPushSupported() && Notification.permission === 'granted') {
            await refreshWebPush(data.user.id);
          }
        } else if (data?.user?.id) {
          await registerForPushNotificationsAsync(data.user.id);
        }

        if (Platform.OS !== 'web') {
          pushTokenListener = Notifications.addPushTokenListener(async (nextToken) => {
            const { data: current } = await supabase.auth.getUser();
            if (!current.user?.id || !nextToken?.data) return;
            await supabase.from('profiles').update({ push_token: nextToken.data }).eq('id', current.user.id);
            await supabase.from('push_tokens').upsert({
              user_id: current.user.id,
              token: nextToken.data,
              platform: Platform.OS,
              last_seen_at: new Date().toISOString(),
              enabled: true,
            }, { onConflict: 'user_id,token' });
          });
        }

        const authListener = supabase.auth.onAuthStateChange((_event, session) => {
          if (session?.user?.id && Platform.OS === 'web') {
            if (isWebPushSupported() && Notification.permission === 'granted') {
              refreshWebPush(session.user.id).catch(() => {});
            }
          } else if (session?.user?.id) {
            registerForPushNotificationsAsync(session.user.id).catch(() => {});
          }
        });
        listener = authListener.data?.subscription;
      } catch (err) {
        console.log('Notification setup skipped or failed:', err);
      }
    };

    setupNotifications();

    return () => {
      if (listener) listener.unsubscribe();
      pushTokenListener?.remove();
    };
  }, []);

  if (!fontsLoaded && !fontError) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0A0E17' }}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  return (
    <ThemeProvider>
      <View style={{ flex: 1, width: '100%', minWidth: 0, overflow: 'hidden' }}>
        <View style={{ flex: 1, width: '100%', minWidth: 0, zIndex: 1 }}>
      <AuthProvider>
        <ToastProvider>
          <InstallPWA />
          {Platform.OS === 'web' && (
            <Head>
              <style>{`
                html, body, #root {
                  width: 100%; min-width: 0; max-width: 100%;
                  margin: 0; padding: 0; overflow-x: hidden;
                }
                #root { display: flex; flex: 1; }
                *, *::before, *::after { box-sizing: border-box; }
              `}</style>
              <link rel="apple-touch-icon" href="/fanek-app-main/icons/apple-touch-icon.png" />
              <link rel="icon" href="/fanek-app-main/icons/favicon.png" />
              <link rel="manifest" href="/fanek-app-main/manifest.webmanifest" />
              <meta name="theme-color" content="#0A0E17" />
              <meta name="mobile-web-app-capable" content="yes" />
              <meta name="apple-mobile-web-app-capable" content="yes" />
              <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
            </Head>
          )}
          <Stack screenOptions={{
              headerShown: false,
              animation: 'fade',
              animationDuration: 280,
              contentStyle: { backgroundColor: 'transparent' },
            }}>
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="support" />
            <Stack.Screen name="notifications" />
            <Stack.Screen name="offers" />
            <Stack.Screen name="technicians" />
            <Stack.Screen name="order/[id]" />
            <Stack.Screen name="wallet" />
            <Stack.Screen name="edit-profile" />
            <Stack.Screen name="certificates" />
            <Stack.Screen name="rate-order" />
            <Stack.Screen name="ledger" />
            <Stack.Screen name="dispute/[id]" />
            <Stack.Screen name="admin" />
            <Stack.Screen name="admin/users" />
            <Stack.Screen name="admin/recharges" />
            <Stack.Screen name="admin/disputes" />
            <Stack.Screen name="admin/offers" />
            <Stack.Screen name="admin/services" />
            <Stack.Screen name="admin/financials" />
            <Stack.Screen name="admin/support-config" />
            <Stack.Screen name="admin/agents" />
            <Stack.Screen name="admin/notifications" />
            <Stack.Screen name="chat/[orderId]" />
            <Stack.Screen name="+not-found" />
          </Stack>
          <RootStatusBar />
        </ToastProvider>
      </AuthProvider>
        </View>
      </View>
    </ThemeProvider>
  );
}
