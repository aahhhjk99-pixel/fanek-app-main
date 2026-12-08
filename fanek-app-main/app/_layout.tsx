import { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import Head from 'expo-router/head';
import { StatusBar } from 'expo-status-bar';
import { useFrameworkReady } from '@/hooks/useFrameworkReady';
import { AuthProvider } from '@/lib/auth';
import { ThemeProvider, useTheme } from '@/lib/theme-context';
import { ToastProvider } from '@/lib/toast';
import { GlassRuntime } from '@/components/GlassRuntime';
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

  // تهيئة إشعارات OneSignal للمتصفح والويب تلقائياً
  useEffect(() => {
    if (Platform.OS === 'web') {
      (window as any).OneSignalDeferred = (window as any).OneSignalDeferred || [];
      (window as any).OneSignalDeferred.push(async function(OneSignal: any) {
        await OneSignal.init({
          appId: "5290c04a-cf2c-4fd1-9ab5-d3c819acb8eb",
        });
      });

      if (!document.getElementById('onesignal-sdk')) {
        const script = document.createElement('script');
        script.id = 'onesignal-sdk';
        script.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
        script.async = true;
        document.head.appendChild(script);
      }
    }
  }, []);

  useEffect(() => {
    const routeFromData = (data: Record<string, unknown> | undefined) => {
      const orderId = data?.orderId ?? data?.order_id;
      if (typeof orderId === 'string' && orderId) {
        router.push(`/order/${orderId}` as any);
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

    const setupNotifications = async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (data?.user?.id) {
          await registerForPushNotificationsAsync(data.user.id);
        }

        const authListener = supabase.auth.onAuthStateChange((_event, session) => {
          if (session?.user?.id) {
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
      <View style={{ flex: 1 }}>
        <GlassRuntime />
        <View style={{ flex: 1, zIndex: 1 }}>
      <AuthProvider>
        <ToastProvider>
          {Platform.OS === 'web' && (
            <Head>
              <link rel="apple-touch-icon" href="./assets/images/icon.png" />
              <link rel="icon" href="./assets/images/favicon.png" />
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
