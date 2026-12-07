import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNetworkStatus } from '@/lib/network';
import { FontSizes, Spacing } from '@/lib/theme';
import { AppButton } from '@/components/AppButton';

/**
 * Thin top banner when offline. Does not block interaction.
 */
export function OfflineBanner() {
  const { isOnline, checking, refresh } = useNetworkStatus();
  const insets = useSafeAreaInsets();

  if (checking || isOnline) return null;

  return (
    <View
      style={[styles.banner, { paddingTop: Math.max(insets.top, 6) }]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <Text style={styles.text}>أنت غير متصل — يتم عرض البيانات المحفوظة</Text>
      <AppButton
        onPress={refresh}
        haptic="light"
        style={styles.btn}
        accessibilityLabel="إعادة المحاولة"
      >
        <Text style={styles.btnText}>إعادة</Text>
      </AppButton>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#92400e',
    paddingBottom: 8,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  text: {
    flex: 1,
    color: '#fffbeb',
    fontFamily: 'Cairo-Medium',
    fontSize: FontSizes.sm,
    textAlign: 'right',
  },
  btn: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    minHeight: 32,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 8,
    borderWidth: 0,
  },
  btnText: {
    color: '#fff',
    fontFamily: 'Cairo-SemiBold',
    fontSize: FontSizes.xs,
  },
});
