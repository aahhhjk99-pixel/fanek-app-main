import React from 'react';
import { Platform, StyleSheet, View, ViewProps, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme } from '@/lib/theme-context';
import { Glass, Radii } from '@/lib/theme';

type GlassViewProps = ViewProps & {
  /** Extra intensity override */
  intensity?: number;
  /** Use lighter blur (for dense UIs / weaker devices) */
  light?: boolean;
  /** Border radius token or number */
  radius?: number;
  /** Disable glass look even if global mode is on */
  forceSolid?: boolean;
  style?: ViewStyle;
  children?: React.ReactNode;
};

/**
 * Liquid Glass surface. When liquidGlass is off (or forceSolid), renders a normal card.
 * Uses expo-blur on native; on web falls back to translucent background.
 */
export function GlassView({
  intensity,
  light = false,
  radius = Radii.card,
  forceSolid = false,
  style,
  children,
  ...rest
}: GlassViewProps) {
  const { mode, colors, liquidGlass } = useTheme();
  const enabled = liquidGlass && !forceSolid;
  const tokens = mode === 'dark' ? Glass.dark : Glass.light;
  const blurAmount =
    intensity ?? (light ? Glass.blurIntensityLight : Glass.blurIntensity);

  if (!enabled) {
    return (
      <View
        {...rest}
        style={[
          {
            backgroundColor: colors.cardBg,
            borderRadius: radius,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.border,
            overflow: 'hidden',
          },
          style,
        ]}
      >
        {children}
      </View>
    );
  }

  // Web: blur is limited — use translucent layers
  if (Platform.OS === 'web') {
    return (
      <View
        {...rest}
        style={[
          ({
            backgroundColor: tokens.bg,
            borderRadius: radius,
            borderWidth: Glass.borderWidth,
            borderColor: tokens.border,
            overflow: 'hidden',
            backdropFilter: `blur(${blurAmount}px)`,
            WebkitBackdropFilter: `blur(${blurAmount}px)`,
          } as ViewStyle),
          style,
        ]}
      >
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFillObject,
            {
              borderRadius: radius,
              borderWidth: Glass.borderWidth,
              borderColor: tokens.highlight,
              opacity: 0.5,
            },
          ]}
        />
        {children}
      </View>
    );
  }

  return (
    <View
      {...rest}
      style={[
        {
          borderRadius: radius,
          overflow: 'hidden',
          borderWidth: Glass.borderWidth,
          borderColor: tokens.border,
        },
        style,
      ]}
    >
      <BlurView
        intensity={blurAmount}
        tint={mode === 'dark' ? 'dark' : 'light'}
        style={StyleSheet.absoluteFillObject}
      />
      {/* Subtle tint + top highlight for glass depth */}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFillObject,
          { backgroundColor: tokens.tint },
        ]}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 1,
          backgroundColor: tokens.highlight,
          opacity: 0.6,
        }}
      />
      <View style={{ backgroundColor: 'transparent' }}>{children}</View>
    </View>
  );
}
