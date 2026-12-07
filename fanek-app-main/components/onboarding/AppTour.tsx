import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  View,
  Dimensions,
  I18nManager,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppButton } from '@/components/AppButton';
import { useTheme } from '@/lib/theme-context';
import { Radii, Spacing, FontSizes } from '@/lib/theme';
import { hapticSelection } from '@/hooks/useHaptics';

const STORAGE_KEY = 'fanek-onboarding-done';

export type TourStep = {
  id: string;
  title: string;
  body: string;
};

const DEFAULT_STEPS: TourStep[] = [
  {
    id: 'home',
    title: 'مرحباً بك في فنّيك',
    body: 'من الشاشة الرئيسية تختار الخدمة أو تبحث عن فني قريب، ويمكنك متابعة طلبك النشط مباشرة.',
  },
  {
    id: 'orders',
    title: 'طلباتك في مكان واحد',
    body: 'تبويب الطلبات يعرض الحالات من القبول حتى الاكتمال. اسحب للتحديث في أي وقت.',
  },
  {
    id: 'track',
    title: 'تتبع مباشر',
    body: 'بعد قبول الفني يمكنك متابعة حالته (في الطريق، وصل، جاري العمل) من صفحة الطلب.',
  },
  {
    id: 'profile',
    title: 'الإعدادات والمظهر',
    body: 'من حسابي تغيّر الوضع الداكن/الفاتح، وتفعّل وضع الزجاج السائل، وتدير بياناتك.',
  },
];

type AppTourProps = {
  /** Force show (e.g. from settings) */
  force?: boolean;
  onDone?: () => void;
  steps?: TourStep[];
};

/**
 * Simple full-screen onboarding. Shown once unless force=true or reset from settings.
 */
export function AppTour({ force = false, onDone, steps = DEFAULT_STEPS }: AppTourProps) {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (force) {
      setVisible(true);
      setIndex(0);
      return;
    }
    AsyncStorage.getItem(STORAGE_KEY)
      .then((v) => {
        if (v !== '1') setVisible(true);
      })
      .catch(() => setVisible(true));
  }, [force]);

  const finish = useCallback(async () => {
    hapticSelection();
    try {
      await AsyncStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // ignore
    }
    setVisible(false);
    onDone?.();
  }, [onDone]);

  const next = () => {
    hapticSelection();
    if (index >= steps.length - 1) {
      finish();
      return;
    }
    setIndex((i) => i + 1);
  };

  if (!visible || steps.length === 0) return null;

  const step = steps[index];

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.cardBg, borderColor: colors.border },
          ]}
          accessibilityRole="summary"
        >
          <Text style={[styles.badge, { color: colors.primary }]}>
            {index + 1} / {steps.length}
          </Text>
          <Text style={[styles.title, { color: colors.text }]}>{step.title}</Text>
          <Text style={[styles.body, { color: colors.subtext }]}>{step.body}</Text>

          <View style={styles.dots}>
            {steps.map((s, i) => (
              <View
                key={s.id}
                style={[
                  styles.dot,
                  {
                    backgroundColor:
                      i === index ? colors.primary : colors.border,
                  },
                ]}
              />
            ))}
          </View>

          <View style={styles.actions}>
            <AppButton
              variant="outline"
              onPress={finish}
              haptic="none"
              style={[styles.btn, { borderColor: colors.border }]}
            >
              <Text style={[styles.btnText, { color: colors.subtext }]}>تخطي</Text>
            </AppButton>
            <AppButton
              variant="primary"
              onPress={next}
              haptic="none"
              style={[styles.btn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
            >
              <Text style={[styles.btnText, { color: '#fff' }]}>
                {index >= steps.length - 1 ? 'ابدأ' : 'التالي'}
              </Text>
            </AppButton>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** Call from settings to show tour again */
export async function resetAppTour(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}

const { width } = Dimensions.get('window');

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  card: {
    width: Math.min(width - 40, 400),
    borderRadius: Radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.lg,
  },
  badge: {
    fontFamily: 'Cairo-SemiBold',
    fontSize: FontSizes.sm,
    marginBottom: Spacing.sm,
    textAlign: I18nManager.isRTL ? 'right' : 'left',
  },
  title: {
    fontFamily: 'Cairo-Bold',
    fontSize: FontSizes.xl,
    marginBottom: Spacing.sm,
    textAlign: 'center',
  },
  body: {
    fontFamily: 'Cairo-Regular',
    fontSize: FontSizes.md,
    lineHeight: 26,
    textAlign: 'center',
    marginBottom: Spacing.lg,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    marginBottom: Spacing.lg,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  btn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: Radii.md,
  },
  btnText: {
    fontFamily: 'Cairo-SemiBold',
    fontSize: FontSizes.md,
    textAlign: 'center',
  },
});
