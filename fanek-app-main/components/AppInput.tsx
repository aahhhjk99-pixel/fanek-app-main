import { forwardRef, useState } from 'react';
import {
  TextInput,
  TextInputProps,
  View,
  StyleSheet,
  Platform,
  StyleProp,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { useTheme } from '@/lib/theme-context';
import { ComponentTokens, Radius, Typography } from '@/lib/design-system';

type Props = TextInputProps & {
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  leftSlot?: React.ReactNode;
  rightSlot?: React.ReactNode;
};

/**
 * حقل إدخال موحّد بدون هالة تركيز مزعجة (خصوصاً على الويب).
 * يستخدم توكنات Design System.
 */
export const AppInput = forwardRef<TextInput, Props>(function AppInput(
  { containerStyle, inputStyle, leftSlot, rightSlot, onFocus, onBlur, style, ...props },
  ref
) {
  const { colors, liquidGlass } = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: liquidGlass ? 'rgba(28, 38, 59, 0.55)' : colors.inputBg,
          borderColor: focused ? colors.primary : colors.inputBorder,
          borderWidth: focused ? 1.5 : 1,
          minHeight: ComponentTokens.input.height,
          borderRadius: ComponentTokens.input.borderRadius,
        },
        containerStyle,
      ]}
    >
      {rightSlot}
      <TextInput
        ref={ref}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        placeholderTextColor={props.placeholderTextColor || colors.subtext}
        selectionColor={colors.primary}
        // يمنع الإطار الأزرق على الويب
        // @ts-expect-error web-only
        outlineStyle="none"
        underlineColorAndroid="transparent"
        style={[
          styles.input,
          {
            color: colors.text,
            fontFamily: Typography.fontFamily.regular,
            fontSize: ComponentTokens.input.fontSize,
          },
          inputStyle,
          style,
          Platform.OS === 'web' ? ({ outlineWidth: 0, outlineStyle: 'none', outlineColor: 'transparent', boxShadow: 'none' } as any) : null,
        ]}
      />
      {leftSlot}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  input: {
    flex: 1,
    paddingVertical: 12,
    textAlign: 'right',
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
});
