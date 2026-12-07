import React from 'react';
import { StyleProp, ViewStyle, Pressable } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import { Motion } from '@/lib/theme';
import { hapticLight } from '@/hooks/useHaptics';
import { useReduceMotion } from '@/hooks/useReduceMotion';

type Props = {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  haptic?: boolean;
  scaleTo?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'link' | 'none';
};

/**
 * Subtle press scale for cards and list rows.
 * Skips scale animation when Reduce Motion is enabled.
 */
export function PressableScale({
  children,
  onPress,
  disabled,
  haptic = true,
  scaleTo = 0.98,
  style,
  accessibilityLabel,
  accessibilityRole = 'button',
}: Props) {
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      disabled={disabled}
      onPressIn={() => {
        if (!reduceMotion) {
          scale.value = withSpring(scaleTo, Motion.spring);
        }
      }}
      onPressOut={() => {
        if (!reduceMotion) {
          scale.value = withSpring(1, Motion.spring);
        }
      }}
      onPress={() => {
        if (haptic) hapticLight();
        onPress?.();
      }}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
    >
      <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
    </Pressable>
  );
}
