import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  GestureResponderEvent,
  StyleSheet,
  TouchableOpacity,
  TouchableOpacityProps,
} from 'react-native';
import { useTheme } from '@/lib/theme-context';

export type AppButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger';

interface AppButtonProps extends Omit<TouchableOpacityProps, 'onPress'> {
  variant?: AppButtonVariant;
  loading?: boolean;
  accessibilityLabel?: string;
  onPress: (event: GestureResponderEvent) => void | Promise<void>;
}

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
  onPress,
  style,
  ...props
}: AppButtonProps) {
  const { colors } = useTheme();
  const inFlight = useRef(false);
  const [internalLoading, setInternalLoading] = useState(false);
  const isLoading = loading || internalLoading;

  const handlePress = async (event: GestureResponderEvent) => {
    if (disabled || isLoading || inFlight.current) return;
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
    <TouchableOpacity
      {...props}
      style={[styles.button, variantStyle, disabled && styles.disabled, style]}
      onPress={handlePress}
      disabled={disabled || isLoading}
      hitSlop={props.hitSlop ?? 8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || getAccessibleText(children) || 'إجراء'}
      accessibilityState={{ disabled: disabled || isLoading, busy: isLoading }}
    >
      {isLoading ? <ActivityIndicator color={variant === 'secondary' || variant === 'outline' || !variant ? colors.text : '#fff'} /> : children}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  disabled: {
    opacity: 0.55,
  },
});