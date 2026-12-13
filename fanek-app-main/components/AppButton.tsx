import React, { useRef } from 'react';
import {
  ActivityIndicator,
  Alert,
  GestureResponderEvent,
  Pressable,
  StyleSheet,
  ViewStyle,
  StyleProp,
  PressableProps,
  Text,
  Platform,
} from 'react-native';
import { useTheme } from '@/lib/theme-context';
import { haptics } from '@/lib/haptics';
import { ComponentTokens, Typography } from '@/lib/design-system';

export type AppButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';

interface AppButtonProps extends Omit<PressableProps, 'onPress' | 'style'> {
  variant?: AppButtonVariant;
  loading?: boolean;
  accessibilityLabel?: string;
  onPress?: (event: GestureResponderEvent) => void | Promise<void>;
  activeOpacity?: number;
  haptic?: 'none' | 'light' | 'medium' | 'success';
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  size?: 'md' | 'sm' | 'icon' | 'lg';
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

/**
 * زر موحّد — يستخدم توكنات Design System.
 * التحميل يظهر فقط عند تمرير loading={true} من الخارج.
 */
export function AppButton({
  children,
  variant = 'ghost',
  loading = false,
  disabled = false,
  accessibilityLabel,
  onPress,
  activeOpacity = 0.88,
  haptic = 'light',
  style,
  size = 'md',
  ...props
}: AppButtonProps) {
  const { colors } = useTheme();
  const inFlight = useRef(false);

  const handlePress = async (event: GestureResponderEvent) => {
    if (!onPress || disabled || loading || inFlight.current) return;
    inFlight.current = true;
    try {
      if (haptic !== 'none') haptics[haptic]();
      await onPress(event);
    } catch {
      Alert.alert('تعذر تنفيذ العملية', 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.');
    } finally {
      inFlight.current = false;
    }
  };

  const variantStyles: Record<AppButtonVariant, ViewStyle> = {
    primary: {
      backgroundColor: colors.primary,
      borderWidth: 0,
    },
    secondary: {
      backgroundColor: colors.cardBg,
      borderWidth: 1,
      borderColor: colors.border,
    },
    outline: {
      backgroundColor: 'transparent',
      borderWidth: 1.5,
      borderColor: colors.primary,
    },
    danger: {
      backgroundColor: colors.error,
      borderWidth: 0,
    },
    ghost: {
      backgroundColor: 'transparent',
      borderWidth: 0,
    },
  };

  const isIcon = size === 'icon';
  const height =
    size === 'sm'
      ? ComponentTokens.button.heightSm
      : size === 'lg'
        ? 56
        : size === 'icon'
          ? ComponentTokens.button.heightIcon
          : ComponentTokens.button.height;

  return (
    <Pressable
      {...props}
      onPress={handlePress}
      disabled={disabled || loading}
      hitSlop={props.hitSlop ?? (isIcon ? 12 : 8)}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || getAccessibleText(children) || 'إجراء'}
      accessibilityState={{ disabled: !!(disabled || loading), busy: loading }}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: height,
          minWidth: isIcon ? height : undefined,
          borderRadius: isIcon ? height / 2 : ComponentTokens.button.borderRadius,
          paddingHorizontal: isIcon ? 0 : size === 'sm' ? 14 : 18,
          paddingVertical: isIcon ? 0 : undefined,
        },
        variantStyles[variant],
        pressed && !disabled && { opacity: activeOpacity, transform: [{ scale: 0.98 }] },
        (disabled || loading) && styles.disabled,
        Platform.OS === 'web'
          ? ({ outlineWidth: 0, outlineStyle: 'none', outlineColor: 'transparent', boxShadow: 'none' } as any)
          : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          color={variant === 'outline' || variant === 'ghost' ? colors.primary : '#fff'}
        />
      ) : (
        children
      )}
    </Pressable>
  );
}

/** نص جاهز داخل الزر الأساسي */
export function AppButtonText({
  children,
  variant = 'primary',
  style,
}: {
  children: React.ReactNode;
  variant?: AppButtonVariant;
  style?: any;
}) {
  const { colors } = useTheme();
  const color =
    variant === 'outline' || variant === 'ghost' || variant === 'secondary'
      ? colors.primary
      : '#FFFFFF';
  return (
    <Text
      style={[
        {
          fontFamily: Typography.fontFamily.bold,
          fontSize: Typography.size.md,
          color,
          textAlign: 'center',
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  disabled: {
    opacity: 0.5,
  },
});
