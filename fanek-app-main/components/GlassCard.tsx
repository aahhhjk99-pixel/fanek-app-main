import { View, StyleSheet, ViewStyle, StyleProp, Platform } from 'react-native';
import { useTheme } from '@/lib/theme-context';
import { Radius } from '@/lib/design-system';

type Props = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  intensity?: number;
};

/**
 * وضع زجاجي خفيف (محاكاة Liquid Glass).
 * إن وُجد expo-blur يُستخدم؛ وإلا شفافية + حدود.
 */
export function GlassCard({ children, style, intensity = 40 }: Props) {
  const { colors, liquidGlass } = useTheme() as any;

  if (!liquidGlass) {
    return (
      <View style={[{ backgroundColor: colors.cardBg, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border }, style]}>
        {children}
      </View>
    );
  }

  try {
    const { BlurView } = require('expo-blur');
    return (
      <View style={[styles.wrap, style]}>
        <BlurView
          intensity={Platform.OS === 'ios' ? intensity : intensity * 0.6}
          tint="default"
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.inner, { borderColor: 'rgba(255,255,255,0.22)' }]}>{children}</View>
      </View>
    );
  } catch {
    return (
      <View
        style={[
          {
            backgroundColor: 'rgba(19, 27, 46, 0.72)',
            borderRadius: Radius.lg,
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.18)',
            overflow: 'hidden',
          },
          style,
        ]}
      >
        {children}
      </View>
    );
  }
}

const styles = StyleSheet.create({
  wrap: { borderRadius: Radius.lg, overflow: 'hidden' },
  inner: { borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden' },
});
