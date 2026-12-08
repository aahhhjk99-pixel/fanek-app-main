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
  const { colors, liquidGlass, mode } = useTheme();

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
      <View style={[styles.wrap, { borderColor: 'rgba(255,255,255,0.28)', backgroundColor: 'transparent' }, style]}>
        <BlurView
          intensity={mode === 'dark' ? 50 : 40}
          tint={mode === 'dark' ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.sheen} />
        <View style={styles.inner}>{children}</View>
      </View>
    );
  } catch {
    return (
      <View
        style={[
          {
            backgroundColor: mode === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.46)',
            borderRadius: Radius.lg,
            borderWidth: 1,
            borderColor: mode === 'dark' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.7)',
            overflow: 'hidden',
          },
          Platform.OS === 'web'
            ? ({
                backdropFilter: 'blur(26px) saturate(1.85)',
                WebkitBackdropFilter: 'blur(26px) saturate(1.85)',
              } as object)
            : null,
          style,
        ]}
      >
        {children}
      </View>
    );
  }
}

const styles = StyleSheet.create({
  wrap: { borderRadius: Radius.lg, overflow: 'hidden', borderWidth: 1 },
  sheen: {
    position: 'absolute',
    top: 0,
    left: 12,
    right: 12,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
  inner: { borderRadius: Radius.lg, overflow: 'hidden' },
});
