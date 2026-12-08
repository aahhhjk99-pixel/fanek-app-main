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
import { Radius } from '@/lib/design-system';

type Props = TextInputProps & {
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  leftSlot?: React.ReactNode;
  rightSlot?: React.ReactNode;
};

/**
 * حقل إدخال موحّد بدون هالة تركيز مزعجة (خصوصاً على الويب).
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
          { color: colors.text },
          inputStyle,
          style,
          Platform.OS === 'web' ? ({ outlineWidth: 0, outline: 'none' } as any) : null,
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
    borderRadius: Radius.md,
    minHeight: 52,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  input: {
    flex: 1,
    fontFamily: 'Cairo-Regular',
    fontSize: 15,
    paddingVertical: 12,
    textAlign: 'right',
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
});
