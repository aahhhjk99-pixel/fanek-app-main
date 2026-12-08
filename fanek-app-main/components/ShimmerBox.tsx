import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, ViewStyle, StyleProp, View } from 'react-native';
import { useTheme } from '@/lib/theme-context';
import { Radius } from '@/lib/design-system';

type Props = {
  width?: number | string;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
};

/** هيكل تحميل (skeleton) بدل مؤشر دائري متكرر */
export function ShimmerBox({ width = '100%', height = 16, borderRadius = Radius.md, style }: Props) {
  const { colors, mode } = useTheme();
  const opacity = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.85, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.35, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        {
          width: width as any,
          height,
          borderRadius,
          backgroundColor: mode === 'dark' ? '#1C263B' : '#E2E8F0',
          opacity,
        },
        style,
      ]}
    />
  );
}

export function ServiceCardSkeleton() {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
      <ShimmerBox width={40} height={40} borderRadius={12} />
      <ShimmerBox height={14} style={{ marginTop: 12 }} />
      <ShimmerBox height={12} width="80%" style={{ marginTop: 8 }} />
      <ShimmerBox height={28} style={{ marginTop: 12 }} borderRadius={10} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '48%',
    borderRadius: Radius.lg,
    padding: 16,
    borderWidth: 1,
    marginBottom: 12,
    minHeight: 150,
  },
});
