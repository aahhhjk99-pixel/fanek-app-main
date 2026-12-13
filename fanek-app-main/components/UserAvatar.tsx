import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useTheme } from '@/lib/theme-context';
import { Typography } from '@/lib/design-system';

type Props = {
  name?: string | null;
  size?: number;
  color?: string;
  style?: ViewStyle;
};

/** صورة رمزية بحرف الاسم — بدون خلفية primary صاخبة */
export function UserAvatar({ name, size = 40, color, style }: Props) {
  const { colors } = useTheme();
  const letter = (name || '').trim().charAt(0) || '؟';
  const bg = color ? `${color}22` : colors.primaryLight;
  const fg = color || colors.primary;

  return (
    <View
      style={[
        styles.base,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
        },
        style,
      ]}
      accessibilityLabel={name ? `صورة ${name}` : 'صورة المستخدم'}
    >
      <Text style={[styles.letter, { color: fg, fontSize: Math.round(size * 0.42) }]}>{letter}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  letter: {
    fontFamily: Typography.fontFamily.bold,
  },
});
