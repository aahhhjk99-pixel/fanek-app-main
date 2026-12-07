import { useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { ChevronRight, Mail, Send } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme-context';
import { useToast } from '@/lib/toast';

export default function ForgotPasswordScreen() {
  const { colors } = useTheme();
  const { show } = useToast();
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    const cleanPhone = phone.trim().replace(/\s+/g, '');
    if (!cleanPhone) {
      show('أدخل رقم الهاتف أولاً', 'error');
      return;
    }
    setLoading(true);
    if (!isValidLibyaPhone(cleanPhone)) {
      show('الرجاء إدخال رقم هاتف ليبي صحيح', 'error');
      setLoading(false);
      return;
    }
    const email = getAuthEmailForPhone(cleanPhone);
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    if (error) {
      await supabase.auth.resetPasswordForEmail(`${cleanPhone}@services.ly`);
    }
    setLoading(false);
    show('إذا كان الحساب موجودًا، سيتم إرسال تعليمات الاستعادة إلى وسيلة الاتصال المسجلة.', 'success');
  };

  return (
    <KeyboardAvoidingView style={[styles.container, { backgroundColor: colors.bg }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} style={styles.backButton} accessibilityLabel="العودة">
          <ChevronRight color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.title, { color: colors.text }]}>استعادة كلمة المرور</Text>
        <View style={styles.headerSpacer} />
      </View>
      <View style={styles.body}>
        <View style={[styles.icon, { backgroundColor: colors.primaryLight }]}><Mail color={colors.primary} size={30} /></View>
        <Text style={[styles.heading, { color: colors.text }]}>هل نسيت كلمة المرور؟</Text>
        <Text style={[styles.description, { color: colors.subtext }]}>أدخل رقم الهاتف المرتبط بحسابك وسنرسل تعليمات الاستعادة عبر Supabase Auth.</Text>
        <Text style={[styles.label, { color: colors.text }]}>رقم الهاتف</Text>
        <View style={[styles.inputWrap, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
          <TextInput value={phone} onChangeText={setPhone} placeholder="091XXXXXXX" placeholderTextColor={colors.subtext} keyboardType="phone-pad" style={[styles.input, { color: colors.text }]} autoCapitalize="none" />
        </View>
        <AppButton onPress={handleSubmit} disabled={loading} style={[styles.submit, { backgroundColor: colors.primary }]}>
          {loading ? <ActivityIndicator color="#fff" /> : <><Send color="#fff" size={18} /><Text style={styles.submitText}>إرسال تعليمات الاستعادة</Text></>}
        </AppButton>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingTop: 50, paddingBottom: 16, paddingHorizontal: 16, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { padding: 4 },
  headerSpacer: { width: 32 },
  title: { fontFamily: 'Cairo-Bold', fontSize: 19 },
  body: { padding: 24, alignItems: 'stretch' },
  icon: { alignSelf: 'center', width: 68, height: 68, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  heading: { fontFamily: 'Cairo-Bold', fontSize: 21, textAlign: 'center' },
  description: { fontFamily: 'Cairo-Regular', fontSize: 14, lineHeight: 24, textAlign: 'center', marginTop: 8, marginBottom: 28 },
  label: { fontFamily: 'Cairo-Medium', fontSize: 14, marginBottom: 8, textAlign: 'right' },
  inputWrap: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14 },
  input: { fontFamily: 'Cairo-Regular', fontSize: 16, paddingVertical: 13, textAlign: 'left' },
  submit: { minHeight: 52, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, marginTop: 22 },
  submitText: { color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 14 },
});
