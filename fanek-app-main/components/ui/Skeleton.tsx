import React, { useEffect } from 'react';
import { StyleSheet, View, ViewStyle, DimensionValue } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
  cancelAnimation,
} from 'react-native-reanimated';
import { useTheme } from '@/lib/theme-context';
import { Radii } from '@/lib/theme';

type SkeletonProps = {
  width?: DimensionValue;
  height?: number;
  borderRadius?: number;
  style?: ViewStyle;
  /** Stop animation when off-screen / not visible to save battery */
  active?: boolean;
};

/**
 * Lightweight shimmer skeleton. Uses opacity pulse (no heavy gradient loop)
 * so it stays cheap on low-end devices.
 */
export function Skeleton({
  width = '100%',
  height = 16,
  borderRadius = Radii.md,
  style,
  active = true,
}: SkeletonProps) {
  const { colors, mode } = useTheme();
  const opacity = useSharedValue(0.35);

  useEffect(() => {
    if (!active) {
      cancelAnimation(opacity);
      opacity.value = 0.35;
      return;
    }
    opacity.value = withRepeat(
      withTiming(0.85, { duration: 900, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
    return () => cancelAnimation(opacity);
  }, [active, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  const baseColor = mode === 'dark' ? '#1E293B' : '#E2E8F0';

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: baseColor,
        },
        animatedStyle,
        style,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

/** Card-shaped skeleton matching service / technician cards */
export function SkeletonCard({ style }: { style?: ViewStyle }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }, style]}>
      <Skeleton width={48} height={48} borderRadius={Radii.lg} />
      <View style={styles.cardBody}>
        <Skeleton width="70%" height={14} />
        <Skeleton width="45%" height={12} style={{ marginTop: 8 }} />
      </View>
    </View>
  );
}

/** List of skeleton cards for loading states */
export function SkeletonList({ count = 4 }: { count?: number }) {
  return (
    <View style={styles.list}>
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i} />
      ))}
    </View>
  );
}

/** Order row skeleton */
export function SkeletonOrderRow({ style }: { style?: ViewStyle }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.orderRow, { backgroundColor: colors.cardBg, borderColor: colors.border }, style]}>
      <Skeleton width={10} height={10} borderRadius={5} />
      <View style={{ flex: 1, marginHorizontal: 12 }}>
        <Skeleton width="55%" height={14} />
        <Skeleton width="35%" height={11} style={{ marginTop: 8 }} />
      </View>
      <Skeleton width={56} height={22} borderRadius={Radii.sm} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: Radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
    gap: 12,
  },
  cardBody: {
    flex: 1,
  },
  list: {
    paddingVertical: 4,
  },
  orderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: Radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
  },
});
