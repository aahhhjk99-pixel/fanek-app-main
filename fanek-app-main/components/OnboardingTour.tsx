
import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Modal, Dimensions } from 'react-native';
import { AppButton } from '@/components/AppButton';
import { useTheme } from '@/lib/theme-context';
import { isOnboardingDone, markOnboardingDone } from '@/lib/onboarding';
import { Radius } from '@/lib/design-system';

const STEPS = [
  { title: 'مرحباً بك في فنّيك', body: 'اطلب سباكة وكهرباء وتكييف بضغطة واحدة من فنيين موثوقين.' },
  { title: 'التشخيص الذكي', body: 'صف العطل أو أرفق صورة — نوجّهك للتخصص المناسب (للاستشارة فقط).' },
  { title: 'تتبع الطلب', body: 'من القبول حتى الفاتورة والتقييم — كل حالة واضحة داخل الطلب.' },
  { title: 'المحفظة والضمان', body: 'للفنيين: شحن عبر وكيل أو كرت. ضمان فنّيك يحمي الطرفين.' },
];

export function OnboardingTour() {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    isOnboardingDone().then((done) => {
      if (!done) setVisible(true);
    });
  }, []);

  const finish = async () => {
    await markOnboardingDone();
    setVisible(false);
  };

  const next = () => {
    if (step >= STEPS.length - 1) finish();
    else setStep((s) => s + 1);
  };

  if (!visible) return null;
  const current = STEPS[step];

  return (
    <Modal visible transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={[styles.card, { backgroundColor: colors.cardBg }]}>
          <Text style={[styles.step, { color: colors.primary }]}>
            {step + 1} / {STEPS.length}
          </Text>
          <Text style={[styles.title, { color: colors.text }]}>{current.title}</Text>
          <Text style={[styles.body, { color: colors.subtext }]}>{current.body}</Text>
          <View style={styles.row}>
            <AppButton onPress={finish} style={{ padding: 12 }}>
              <Text style={{ color: colors.subtext, fontFamily: 'Cairo-Medium' }}>تخطي</Text>
            </AppButton>
            <AppButton variant="primary" onPress={next} style={styles.next}>
              <Text style={styles.nextText}>{step >= STEPS.length - 1 ? 'ابدأ' : 'التالي'}</Text>
            </AppButton>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    borderRadius: Radius.xxl,
    padding: 22,
  },
  step: { fontFamily: 'Cairo-Bold', fontSize: 13, textAlign: 'right', marginBottom: 8 },
  title: { fontFamily: 'Cairo-Bold', fontSize: 20, textAlign: 'right', marginBottom: 10 },
  body: { fontFamily: 'Cairo-Regular', fontSize: 14, lineHeight: 24, textAlign: 'right', marginBottom: 22 },
  row: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  next: { paddingHorizontal: 24, paddingVertical: 12, borderRadius: Radius.md },
  nextText: { color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 15 },
});
