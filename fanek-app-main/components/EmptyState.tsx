import { View, Text, StyleSheet } from 'react-native';
import { AppButton, AppButtonText } from '@/components/AppButton';
import { useTheme } from '@/lib/theme-context';
import { Radius, Space, States, Typography } from '@/lib/design-system';

type Props = {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: string;
};

export function EmptyState({
  title = States.empty.title,
  description = States.empty.description,
  actionLabel,
  onAction,
  icon = '📭',
}: Props) {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap} accessibilityRole="summary">
      <Text style={styles.icon}>{icon}</Text>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      {description ? (
        <Text style={[styles.desc, { color: colors.subtext }]}>{description}</Text>
      ) : null}
      {actionLabel && onAction ? (
        <AppButton variant="primary" onPress={onAction} style={styles.btn}>
          <AppButtonText>{actionLabel}</AppButtonText>
        </AppButton>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    paddingVertical: Space.xxl,
    paddingHorizontal: Space.xl,
  },
  icon: { fontSize: 40, marginBottom: Space.md },
  title: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.size.lg,
    textAlign: 'center',
    marginBottom: 6,
  },
  desc: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.size.sm,
    textAlign: 'center',
    lineHeight: 22,
  },
  btn: {
    marginTop: Space.lg,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: Radius.md,
  },
});
