import React, { ReactNode } from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import Animated, {
  SharedValue,
  useAnimatedStyle,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme-context';
import { FontSizes, Radii } from '@/lib/theme';
import { AppButton } from '@/components/AppButton';
import { ChevronLeft } from 'lucide-react-native';
import { router } from 'expo-router';

type CollapsibleHeaderProps = {
  title: string;
  subtitle?: string;
  /** Scroll Y shared value from Reanimated scroll handler */
  scrollY: SharedValue<number>;
  /** Expanded height of the large title area */
  expandedHeight?: number;
  onBack?: () => void;
  right?: ReactNode;
  style?: ViewStyle;
};

/**
 * Collapses from large title to compact bar while scrolling.
 * Pass the same scrollY used by Animated.ScrollView onScroll.
 */
export function CollapsibleHeader({
  title,
  subtitle,
  scrollY,
  expandedHeight = 96,
  onBack,
  right,
  style,
}: CollapsibleHeaderProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const topPad = Math.max(insets.top, 12);

  const barStyle = useAnimatedStyle(() => {
    const h = interpolate(
      scrollY.value,
      [0, expandedHeight],
      [expandedHeight + topPad, 52 + topPad],
      Extrapolation.CLAMP
    );
    return { height: h };
  });

  const largeTitleStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      scrollY.value,
      [0, expandedHeight * 0.55],
      [1, 0],
      Extrapolation.CLAMP
    );
    const translateY = interpolate(
      scrollY.value,
      [0, expandedHeight],
      [0, -12],
      Extrapolation.CLAMP
    );
    return { opacity, transform: [{ translateY }] };
  });

  const smallTitleStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      scrollY.value,
      [expandedHeight * 0.45, expandedHeight],
      [0, 1],
      Extrapolation.CLAMP
    );
    return { opacity };
  });

  const handleBack = () => {
    if (onBack) onBack();
    else router.back();
  };

  return (
    <Animated.View
      style={[
        styles.wrap,
        {
          backgroundColor: colors.headerBg,
          borderBottomColor: colors.border,
          paddingTop: topPad,
        },
        barStyle,
        style,
      ]}
    >
      <View style={styles.row}>
        <AppButton
          onPress={handleBack}
          accessibilityLabel="رجوع"
          style={styles.backBtn}
          haptic="light"
        >
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Animated.Text
          style={[styles.smallTitle, { color: colors.text }, smallTitleStyle]}
          numberOfLines={1}
        >
          {title}
        </Animated.Text>
        <View style={styles.right}>{right}</View>
      </View>
      <Animated.View style={[styles.largeBlock, largeTitleStyle]}>
        <Text style={[styles.largeTitle, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.subtext }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    zIndex: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    minHeight: 44,
  },
  backBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 0,
  },
  smallTitle: {
    flex: 1,
    fontFamily: 'Cairo-Bold',
    fontSize: FontSizes.md,
    textAlign: 'center',
  },
  right: {
    minWidth: 44,
    alignItems: 'flex-end',
  },
  largeBlock: {
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  largeTitle: {
    fontFamily: 'Cairo-Bold',
    fontSize: FontSizes.xxl,
    textAlign: 'right',
  },
  subtitle: {
    fontFamily: 'Cairo-Regular',
    fontSize: FontSizes.sm,
    marginTop: 2,
    textAlign: 'right',
  },
});
