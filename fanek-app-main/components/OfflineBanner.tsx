import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { useTheme } from '@/lib/theme-context';
import { Space, States, Typography } from '@/lib/design-system';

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
    <View
      style={[styles.bar, { backgroundColor: colors.warning }]}
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
    >
      <Text style={styles.text}>
        {States.offline.title} — {States.offline.description}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingVertical: Space.sm,
    paddingHorizontal: Space.md,
  },
  text: {
    color: '#0A0E17',
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.size.sm,
    textAlign: 'center',
  },
});
