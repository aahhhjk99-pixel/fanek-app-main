import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { useTheme } from '@/lib/theme-context';

/** شريط يظهر عند انقطاع الشبكة — بدون مكتبات إلزامية */
export function OfflineBanner() {
  const { colors } = useTheme();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    try {
      const NetInfo = require('@react-native-community/netinfo');
      unsub = NetInfo.addEventListener((state: any) => {
        const offlineNow = !(state.isConnected && state.isInternetReachable !== false);
        setOffline(offlineNow);
      });
    } catch {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const goOff = () => setOffline(true);
        const goOn = () => setOffline(false);
        window.addEventListener('offline', goOff);
        window.addEventListener('online', goOn);
        setOffline(!navigator.onLine);
        unsub = () => {
          window.removeEventListener('offline', goOff);
          window.removeEventListener('online', goOn);
        };
      }
    }
    return () => unsub?.();
  }, []);

  if (!offline) return null;

  return (
    <View style={[styles.bar, { backgroundColor: colors.warning }]} accessibilityLiveRegion="polite">
      <Text style={styles.text}>لا يوجد اتصال بالإنترنت — بعض البيانات قد تكون غير محدّثة</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { paddingVertical: 8, paddingHorizontal: 12 },
  text: { color: '#0A0E17', fontFamily: 'Cairo-Medium', fontSize: 12, textAlign: 'center' },
});
