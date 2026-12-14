import { View, Text, StyleSheet } from 'react-native';
import { AppButton } from '@/components/AppButton';
import { Sun, Moon } from 'lucide-react-native';
import { useTheme } from '@/lib/theme-context';
import { Radii } from '@/lib/theme';

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { mode, toggle, colors } = useTheme();

  if (compact) {
    return (
      <AppButton
        size="icon"
        variant="ghost"
        onPress={toggle}
        haptic="none"
        style={[styles.compactBtn, { backgroundColor: colors.inputBg, borderColor: colors.border }]}
        accessibilityLabel={mode === 'light' ? 'تفعيل الوضع الداكن' : 'تفعيل الوضع الفاتح'}
      >
        {mode === 'light' ? <Moon color={colors.text} size={22} /> : <Sun color={colors.accent} size={22} />}
      </AppButton>
    );
  }

  return (
    <AppButton
      variant="secondary"
      onPress={toggle}
      haptic="none"
      style={[styles.toggle, { backgroundColor: colors.inputBg, borderColor: colors.border }]}
      accessibilityLabel={mode === 'light' ? 'الوضع الحالي: فاتح. اضغط للداكن' : 'الوضع الحالي: داكن. اضغط للفاتح'}
    >
      <View style={[styles.option, mode === 'light' && { backgroundColor: colors.cardBg }]}>
        <Sun color={mode === 'light' ? colors.accent : colors.subtext} size={16} />
        {mode === 'light' && <Text style={[styles.optionText, { color: colors.text }]}>فاتح</Text>}
      </View>
      <View style={[styles.option, mode === 'dark' && { backgroundColor: colors.cardBg }]}>
        <Moon color={mode === 'dark' ? colors.primary : colors.subtext} size={16} />
        {mode === 'dark' && <Text style={[styles.optionText, { color: colors.text }]}>داكن</Text>}
      </View>
    </AppButton>
  );
}

const styles = StyleSheet.create({
  compactBtn: {
    width: 36,
    height: 36,
    minHeight: 36,
    minWidth: 36,
    borderRadius: 18,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 0,
  },
  toggle: {
    flexDirection: 'row',
    borderRadius: Radii.md,
    padding: 4,
    borderWidth: 1,
    gap: 4,
    minHeight: 44,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: Radii.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  optionText: {
    fontFamily: 'Cairo-Medium',
    fontSize: 13,
  },
});
