import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useTheme } from '@/lib/theme-context';
import { Radii, Spacing, FontSizes } from '@/lib/theme';
import { AppButton } from '@/components/AppButton';
import { hapticLight } from '@/hooks/useHaptics';

export type EmptyStateVariant =
  | 'orders'
  | 'favorites'
  | 'technicians'
  | 'notifications'
  | 'search'
  | 'offline'
  | 'saved'
  | 'chat'
  | 'generic';

type EmptyStateProps = {
  variant?: EmptyStateVariant;
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: ViewStyle;
  /** Distinguish empty vs load failure */
  isError?: boolean;
};

const DEFAULTS: Record<
  EmptyStateVariant,
  { title: string; description: string; emoji: string }
> = {
  orders: {
    title: 'لا توجد طلبات حالياً',
    description: 'عندما تنشئ طلباً جديداً سيظهر هنا مع حالته وتفاصيله.',
    emoji: '📋',
  },
  favorites: {
    title: 'لا توجد عناصر مفضلة',
    description: 'أضف الخدمات أو الفنيين إلى المفضلة للوصول السريع لاحقاً.',
    emoji: '⭐',
  },
  technicians: {
    title: 'لا يوجد فنيون متاحون',
    description: 'جرّب توسيع نطاق البحث أو اختر خدمة أخرى.',
    emoji: '🔧',
  },
  notifications: {
    title: 'لا توجد إشعارات',
    description: 'ستصلك هنا تحديثات الطلبات والعروض والتنبيهات المهمة.',
    emoji: '🔔',
  },
  search: {
    title: 'لا توجد نتائج',
    description: 'جرّب كلمات بحث مختلفة أو تحقق من الإملاء.',
    emoji: '🔍',
  },
  offline: {
    title: 'أنت غير متصل بالإنترنت',
    description: 'يتم عرض البيانات المحفوظة مسبقاً. ستُحدَّث تلقائياً عند عودة الاتصال.',
    emoji: '📡',
  },
  saved: {
    title: 'لا توجد بيانات محفوظة',
    description: 'عند توفر اتصال بالإنترنت ستظهر البيانات هنا.',
    emoji: '💾',
  },
  chat: {
    title: 'لا توجد محادثات',
    description: 'ابدأ محادثة مع الفني من صفحة الطلب بعد قبول العرض.',
    emoji: '💬',
  },
  generic: {
    title: 'لا توجد بيانات',
    description: 'لا يوجد محتوى لعرضه في الوقت الحالي.',
    emoji: '📭',
  },
};

/**
 * Unified empty / error state. Use isError=true when the list failed to load
 * instead of being naturally empty.
 */
export function EmptyState({
  variant = 'generic',
  title,
  description,
  actionLabel,
  onAction,
  style,
  isError = false,
}: EmptyStateProps) {
  const { colors } = useTheme();
  const defaults = DEFAULTS[variant];

  const finalTitle = title ?? (isError ? 'تعذر تحميل البيانات' : defaults.title);
  const finalDescription =
    description ??
    (isError
      ? 'تحقق من اتصالك بالإنترنت ثم أعد المحاولة.'
      : defaults.description);

  const handleAction = () => {
    hapticLight();
    onAction?.();
  };

  return (
    <View
      style={[styles.wrap, style]}
      accessibilityRole="summary"
      accessibilityLabel={`${finalTitle}. ${finalDescription}`}
    >
      <Text style={styles.emoji} accessible={false}>
        {isError ? '⚠️' : defaults.emoji}
      </Text>
      <Text style={[styles.title, { color: colors.text }]}>{finalTitle}</Text>
      <Text style={[styles.desc, { color: colors.subtext }]}>{finalDescription}</Text>
      {actionLabel && onAction ? (
        <AppButton
          variant="primary"
          onPress={handleAction}
          style={styles.btn}
          accessibilityLabel={actionLabel}
        >
          <Text style={styles.btnText}>{actionLabel}</Text>
        </AppButton>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.xl,
    minHeight: 220,
  },
  emoji: {
    fontSize: 44,
    marginBottom: Spacing.md,
  },
  title: {
    fontFamily: 'Cairo-Bold',
    fontSize: FontSizes.lg,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  desc: {
    fontFamily: 'Cairo-Regular',
    fontSize: FontSizes.sm,
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 320,
  },
  btn: {
    marginTop: Spacing.lg,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.md,
    minWidth: 140,
  },
  btnText: {
    fontFamily: 'Cairo-SemiBold',
    fontSize: FontSizes.md,
    color: '#fff',
  },
});
