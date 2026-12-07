import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  GestureResponderEvent,
  StyleSheet,
  TouchableOpacity,
  TouchableOpacityProps,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import { useTheme } from '@/lib/theme-context';
import { Radii, Motion } from '@/lib/theme';
import { hapticLight, hapticMedium } from '@/hooks/useHaptics';

export type AppButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger';

interface AppButtonProps extends Omit<TouchableOpacityProps, 'onPress'> {
  variant?: AppButtonVariant;
  loading?: boolean;
  accessibilityLabel?: string;
  /** Haptic intensity: light (default) | medium | none */
  haptic?: 'light' | 'medium' | 'none';
  onPress: (event: GestureResponderEvent) => void | Promise<void>;
}

const AnimatedTouchable = Animated.createAnimatedComponent(TouchableOpacity);

function getAccessibleText(children: React.ReactNode): string {
  return React.Children.toArray(children)
    .map((child) => {
      if (typeof child === 'string' || typeof child === 'number') return String(child);
      if (React.isValidElement<{ children?: React.ReactNode }>(child)) {
        return getAccessibleText(child.props.children);
      }
      return '';
    })
    .filter(Boolean)
    .join(' ')
    .trim();
}

export function AppButton({
  children,
  variant,
  loading = false,
  disabled = false,
  accessibilityLabel,
  haptic = 'light',
  onPress,
  style,
  onPressIn,
  onPressOut,
  ...props
}: AppButtonProps) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const inFlight = useRef(false);
  const [internalLoading, setInternalLoading] = useState(false);
  const isLoading = loading || internalLoading;
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = (e: any) => {
    if (!reduceMotion) scale.value = withSpring(0.97, Motion.spring);
    onPressIn?.(e);
  };

  const handlePressOut = (e: any) => {
    if (!reduceMotion) scale.value = withSpring(1, Motion.spring);
    onPressOut?.(e);
  };

  const handlePress = async (event: GestureResponderEvent) => {
    if (disabled || isLoading || inFlight.current) return;
    if (haptic === 'light') hapticLight();
    else if (haptic === 'medium') hapticMedium();
    inFlight.current = true;
    setInternalLoading(true);
    try {
      await onPress(event);
    } catch {
      Alert.alert('تعذر تنفيذ العملية', 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.');
    } finally {
      inFlight.current = false;
      setInternalLoading(false);
    }
  };

  const variantStyles = {
    primary: { backgroundColor: colors.accent, borderColor: colors.accent },
    secondary: { backgroundColor: colors.cardBg, borderColor: colors.border },
    outline: { backgroundColor: 'transparent', borderColor: colors.primary },
    danger: { backgroundColor: colors.error, borderColor: colors.error },
  };
  const variantStyle = variant ? variantStyles[variant] : undefined;

  return (
    <AnimatedTouchable
      {...props}
      style={[styles.button, variantStyle, disabled && styles.disabled, animatedStyle, style]}
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled || isLoading}
      hitSlop={props.hitSlop ?? 8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || getAccessibleText(children) || 'إجراء'}
      accessibilityState={{ disabled: disabled || isLoading, busy: isLoading }}
      activeOpacity={0.9}
    >
      {isLoading ? (
        <ActivityIndicator
          color={
            variant === 'secondary' || variant === 'outline' || !variant
              ? colors.text
              : '#fff'
          }
        />
      ) : (
        children
      )}
    </AnimatedTouchable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: Radii.button,
    borderWidth: StyleSheet.hairlineWidth,
  },
  disabled: {
    opacity: 0.55,
  },
});
