import { useState } from 'react';
import { router } from 'expo-router';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  View,
  Linking,
} from 'react-native';
import { ChevronRight, MessageCircle } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { AppInput } from '@/components/AppInput';
import { useTheme } from '@/lib/theme-context';
import { useToast } from '@/lib/toast';
import { isValidLibyaPhone, normalizeLibyaPhone, getAuthEmailForPhone } from '@/lib/phone';
import { WHATSAPP_NUMBER, BRAND_NAME } from '@/lib/constants';
import { supabase } from '@/lib/supabase';

export default function ForgotPasswordScreen() {
  const { colors } = useTheme();
  const { show } = useToast();
  const [phone, setPhone] = useState('');

  const openWhatsApp = async () => {
    const clean = phone.trim().replace(/\s+/g, '');
    if (!clean || !isValidLibyaPhone(clean)) {
      show('أدخل رقم هاتف ليبي صحيح مرتبط بحسابك', 'error');
      return;
    }
    const normalized = normalizeLibyaPhone(clean);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(getAuthEmailForPhone(normalized));
    if (resetError) {
      show('تعذر إرسال رابط الاستعادة. تحقق من الرقم أو تواصل مع الدعم عبر واتساب.', 'error');
      return;
    }
    const msg = encodeURIComponent(
      `السلام عليكم، أحتاج استعادة كلمة مرور حسابي في ${BRAND_NAME}.\nرقم الهاتف: ${normalized}`
    );
    const wa = WHATSAPP_NUMBER.replace(/[^\d]/g, '') || '218930656956';
    const url = `https://wa.me/${wa}?text=${msg}`;
    try {
      await Linking.openURL(url);
      show('سيتم فتح واتساب لإكمال الاستعادة مع الدعم', 'success');
    } catch {
      show('تعذر فتح واتساب. تأكد أنه مثبت على الجهاز', 'error');
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} style={styles.backButton} accessibilityLabel="العودة">
          <ChevronRight color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.title, { color: colors.text }]}>استعادة كلمة المرور</Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={styles.body}>
        <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <View style={[styles.icon, { backgroundColor: colors.primaryLight }]}>
            <MessageCircle color={colors.primary} size={28} />
          </View>
          <Text style={[styles.heading, { color: colors.text }]}>الاستعادة عبر واتساب</Text>
          <Text style={[styles.hint, { color: colors.subtext }]}>
            أدخل رقم هاتفك المسجّل في الحساب. سنفتح واتساب مع رسالة جاهزة لفريق الدعم لإعادة تعيين كلمة المرور بعد التحقق من هويتك.
          </Text>

          <Text style={[styles.label, { color: colors.subtext }]}>رقم الهاتف</Text>
          <AppInput
            value={phone}
            onChangeText={setPhone}
            placeholder="09xxxxxxxx"
            keyboardType="phone-pad"
            autoCapitalize="none"
          />

          <AppButton variant="primary" onPress={openWhatsApp} style={styles.submit}>
            <Text style={styles.submitText}>فتح واتساب للاستعادة</Text>
          </AppButton>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingTop: 50,
    paddingBottom: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: { padding: 4 },
  title: { fontFamily: 'Cairo-Bold', fontSize: 18 },
  headerSpacer: { width: 28 },
  body: { padding: 20 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    alignItems: 'stretch',
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 14,
  },
  heading: { fontFamily: 'Cairo-Bold', fontSize: 18, textAlign: 'center', marginBottom: 8 },
  hint: { fontFamily: 'Cairo-Regular', fontSize: 13, textAlign: 'center', lineHeight: 22, marginBottom: 18 },
  label: { fontFamily: 'Cairo-Medium', fontSize: 13, textAlign: 'right', marginBottom: 6 },
  submit: { borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 4 },
  submitText: { color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 15 },
});
