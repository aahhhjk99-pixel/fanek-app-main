import { useState, useEffect, useRef } from 'react';
import { router } from 'expo-router';
import {
  View,
  Text,
  Image,
  StyleSheet,
  ScrollView,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  Animated,
  Easing,
} from 'react-native';
import { AppButton } from '@/components/AppButton';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, Phone, Check, Eye, EyeOff } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '@/lib/theme-context';
import { useToast } from '@/lib/toast';
import { BRAND_NAME, BRAND_LOGO } from '@/lib/constants';

const REMEMBERED_PHONE_KEY = 'fanek.remembered_phone';

export default function LoginScreen() {
  const { colors, mode } = useTheme();
  const { show } = useToast();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const formY = useRef(new Animated.Value(28)).current;
  const formOpacity = useRef(new Animated.Value(0)).current;
  const headerFloat = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(formOpacity, { toValue: 1, duration: 420, useNativeDriver: true }),
      Animated.spring(formY, { toValue: 0, friction: 9, tension: 55, useNativeDriver: true }),
    ]).start();
    const floatAnimation = Animated.loop(Animated.sequence([
      Animated.timing(headerFloat, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(headerFloat, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    floatAnimation.start();
    AsyncStorage.getItem(REMEMBERED_PHONE_KEY)
      .then((savedPhone) => {
        if (savedPhone) setPhone(savedPhone);
      })
      .catch(() => {});
    return () => floatAnimation.stop();
  }, []);

  const handleLogin = async () => {
    setError('');

    if (!phone.trim() || !password.trim()) {
      const msg = 'الرجاء إدخال رقم الهاتف وكلمة المرور';
      setError(msg);
      show(msg, 'error');
      return;
    }

    setLoading(true);

    try {
      const cleanPhone = phone.trim().replace(/\s+/g, '');
      const email = `${cleanPhone}@services.ly`;

      // 1. تسجيل الدخول
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError || !data.session) {
        throw new Error('رقم الهاتف أو كلمة المرور غير صحيحة');
      }

      // 2. حفظ الرقم دائماً لضمان عدم طرد المستخدم عند فتح التطبيق
      if (rememberMe) {
        await AsyncStorage.setItem(REMEMBERED_PHONE_KEY, cleanPhone);
      } else {
        await AsyncStorage.removeItem(REMEMBERED_PHONE_KEY);
      }

      // 3. التحقق من وجود ملف شخصي (Profile) وتوليده إن لم يوجد
      const userId = data.session.user.id;
      const { data: profileData } = await supabase
        .from('profiles')
        .select('id, role, account_status')
        .eq('id', userId)
        .maybeSingle();

      if (profileData?.account_status === 'banned') {
        await supabase.auth.signOut();
        throw new Error('هذا الحساب موقوف');
      }

      if (!profileData) {
        const metadataRole = data.session.user.user_metadata?.role;
        const role = metadataRole === 'customer' || metadataRole === 'technician' || metadataRole === 'admin'
          ? metadataRole
          : null;
        if (!role) {
          await supabase.auth.signOut();
          throw new Error('ملف المستخدم غير مكتمل. أعد التسجيل أو تواصل مع الدعم');
        }
        const { error: profileInsertError } = await supabase.from('profiles').insert({
          id: userId,
          full_name: typeof data.session.user.user_metadata?.full_name === 'string'
            ? data.session.user.user_metadata.full_name
            : null,
          phone: cleanPhone,
          role,
          account_status: 'active',
          verification_status: role === 'customer' || role === 'admin' ? 'approved' : 'pending',
        });
        if (profileInsertError) {
          await supabase.auth.signOut();
          throw new Error('تعذر إنشاء ملف المستخدم: ' + profileInsertError.message);
        }
      } else if (profileData.role !== 'customer' && profileData.role !== 'technician' && profileData.role !== 'admin') {
        await supabase.auth.signOut();
        throw new Error('دور المستخدم غير صالح');
      }

      show('تم تسجيل الدخول بنجاح', 'success');

      // 4. مهلة بسيطة (150ms) لاستقرار الجلسة في AuthContext قبل التوجيه
      setTimeout(() => {
        setLoading(false);
        router.replace('/(tabs)');
      }, 150);

    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'حدث خطأ أثناء تسجيل الدخول';
      setError(msg);
      show(msg, 'error');
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <StatusBar barStyle={mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.bg} />

      {/* مرجع بصري مستوحى من التصميم المرفق: بطاقة داكنة وشعار متحرك دون نسخ الرسم */}
      <LinearGradient colors={['#1B1B1B', '#0D0D0D', '#050505']} style={styles.header}>
        <View style={styles.headerTopRow}>
          <AppButton onPress={() => router.back()} style={styles.backBtn}>
            <ChevronRight color="#F5D061" size={24} />
          </AppButton>
          <Text style={styles.headerTitle}>تسجيل الدخول</Text>
          <View style={styles.headerSpacer} />
        </View>
        <View style={styles.headerContent}>
          <Animated.View style={[styles.headerLogoHalo, { transform: [{ translateY: headerFloat.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }] }]}>
            <View style={styles.headerLogoRing}>
              <Image source={require('../../assets/images/icon.png')} style={styles.headerLogo} resizeMode="contain" />
            </View>
          </Animated.View>
          <View style={styles.headerCopy}>
            <Text style={styles.headerBrand}>{BRAND_NAME} {BRAND_LOGO}</Text>
            <Text style={styles.headerSubtitle}>فنيون محترفون،{`\n`}يصلون لباب بيتك.</Text>
          </View>
        </View>
      </LinearGradient>

      <Animated.ScrollView
        contentContainerStyle={[styles.body, { backgroundColor: colors.cardBg, borderTopLeftRadius: 30, borderTopRightRadius: 30 }]}
        style={{ opacity: formOpacity, transform: [{ translateY: formY }] }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Icon / الأيقونة الملكية */}
        <View style={styles.iconCircle}>
          <Image source={require('../../assets/images/icon.png')} style={styles.loginLogo} resizeMode="contain" />
        </View>

        <Text style={[styles.brandName, { color: colors.text }]}>
          {BRAND_NAME} {BRAND_LOGO}
        </Text>
        <Text style={[styles.subtitle, { color: colors.subtext }]}>
          أدخل رقم هاتفك وكلمة المرور للمتابعة
        </Text>

        {/* Input: Phone */}
        <View style={styles.inputGroup}>
          <Text style={[styles.label, { color: colors.text }]}>رقم الهاتف</Text>
          <View style={[styles.phoneInput, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
            <Phone color={colors.accent} size={20} style={{ marginLeft: 8 }} />
            <TextInput
              style={[styles.phoneField, { color: colors.text }]}
              value={phone}
              onChangeText={setPhone}
              placeholder="091XXXXXXX"
              placeholderTextColor="#6B7280"
              keyboardType="phone-pad"
            />
          </View>
        </View>

        {/* Input: Password */}
        <View style={styles.inputGroup}>
          <Text style={[styles.label, { color: colors.text }]}>كلمة المرور</Text>
          <View style={styles.passwordInputGroup}>
            <TextInput
              style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
              value={password}
              onChangeText={setPassword}
              placeholder="******"
              placeholderTextColor="#6B7280"
              secureTextEntry={!passwordVisible}
            />
            <AppButton
              style={styles.passwordToggle}
              onPress={() => setPasswordVisible((visible) => !visible)}
              accessibilityLabel={passwordVisible ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
            >
              {passwordVisible ? <EyeOff color="#94A3B8" size={19} /> : <Eye color="#94A3B8" size={19} />}
            </AppButton>
          </View>

          <AppButton onPress={() => router.push('/(auth)/forgot-password' as any)} style={styles.forgotLink}>
            <Text style={styles.forgotLinkText}>نسيت كلمة المرور؟</Text>
          </AppButton>
        </View>

        {/* Remember Me */}
        <AppButton
          style={styles.rememberMeRow}
          onPress={() => setRememberMe(!rememberMe)}
          activeOpacity={0.7}
        >
          <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
            {rememberMe && <Check color="#0B0B0E" size={14} strokeWidth={3} />}
          </View>
            <Text style={[styles.rememberMeText, { color: colors.text }]}>تذكرني دائماً</Text>
        </AppButton>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        {/* Submit Button */}
        <AppButton
          style={[styles.loginBtn, { backgroundColor: colors.primary }, loading && styles.loginBtnDisabled]}
          onPress={handleLogin}
          disabled={loading}
          activeOpacity={0.8}
        >
          {loading ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={[styles.loginBtnText, { color: '#fff' }]}>دخول</Text>
          )}
        </AppButton>

        {/* Signup Link */}
        <AppButton onPress={() => router.push('/(auth)')} style={styles.signupLink}>
          <Text style={styles.signupLinkText}>ليس لديك حساب؟ سجل الآن</Text>
        </AppButton>
      </Animated.ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0A0E17' },
  header: {
    paddingTop: 48,
    paddingBottom: 24,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 34,
    borderBottomRightRadius: 34,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 14,
    elevation: 8,
  },
  headerTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerSpacer: { width: 32 },
  backBtn: { padding: 4 },
  headerTitle: {
    fontFamily: 'Cairo-Bold',
    fontSize: 20,
    color: '#F5D061',
  },
  headerContent: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 8, paddingTop: 14 },
  headerLogoHalo: { width: 112, height: 112, alignItems: 'center', justifyContent: 'center', borderRadius: 56, backgroundColor: 'rgba(212,175,55,0.10)' },
  headerLogoRing: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#D4AF37', backgroundColor: '#0D0D0D', shadowColor: '#D4AF37', shadowOpacity: 0.35, shadowRadius: 14, elevation: 6 },
  headerLogo: { width: 64, height: 64 },
  headerCopy: { flex: 1, alignItems: 'flex-end' },
  headerBrand: { fontFamily: 'Cairo-Bold', fontSize: 25, color: '#FFFFFF', marginBottom: 3 },
  headerSubtitle: { fontFamily: 'Cairo-Medium', fontSize: 13, lineHeight: 22, textAlign: 'right', color: '#D4D4D8' },
  body: {
    flexGrow: 1,
    padding: 24,
    paddingTop: 30,
    paddingBottom: 40,
  },
  iconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: 'rgba(212, 175, 55, 0.12)',
    borderWidth: 1.5,
    borderColor: '#D4AF37',
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'center',
    marginBottom: 16,
    shadowColor: '#D4AF37',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 6,
  },
  loginLogo: { width: 54, height: 54 },
  brandName: {
    fontFamily: 'Cairo-Bold',
    fontSize: 22,
    textAlign: 'center',
    color: '#D4AF37',
    marginBottom: 4,
  },
  subtitle: {
    fontFamily: 'Cairo-Regular',
    fontSize: 14,
    textAlign: 'center',
    color: '#A1A1AA',
    marginBottom: 32,
  },
  inputGroup: { marginBottom: 18 },
  label: {
    fontFamily: 'Cairo-Medium',
    fontSize: 14,
    color: '#E4E4E7',
    marginBottom: 8,
  },
  input: {
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontFamily: 'Cairo-Regular',
    fontSize: 16,
    backgroundColor: '#16161A',
    borderColor: 'rgba(212, 175, 55, 0.3)',
    borderWidth: 1,
    color: '#FFFFFF',
  },
  phoneInput: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#16161A',
    borderColor: 'rgba(212, 175, 55, 0.3)',
    borderWidth: 1,
  },
  passwordInputGroup: { position: 'relative' },
  passwordToggle: { position: 'absolute', left: 10, top: 8, padding: 6 },
  phoneField: {
    flex: 1,
    fontFamily: 'Cairo-Regular',
    fontSize: 16,
    textAlign: 'left',
    color: '#FFFFFF',
  },
  rememberMeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 20,
    marginTop: 4,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: '#D4AF37',
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxChecked: {
    backgroundColor: '#D4AF37',
    borderColor: '#D4AF37',
  },
  rememberMeText: {
    fontFamily: 'Cairo-Regular',
    fontSize: 14,
    color: '#E4E4E7',
  },
  errorText: {
    fontFamily: 'Cairo-Regular',
    fontSize: 14,
    color: '#EF4444',
    marginBottom: 16,
    textAlign: 'center',
  },
  loginBtn: {
    backgroundColor: '#D4AF37',
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    height: 54,
    shadowColor: '#D4AF37',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 4,
  },
  loginBtnDisabled: { opacity: 0.7 },
  loginBtnText: {
    fontFamily: 'Cairo-Bold',
    fontSize: 16,
    color: '#0B0B0E',
  },
  forgotLink: { alignSelf: 'flex-start', paddingVertical: 4, marginTop: -10, marginBottom: 12 },
  forgotLinkText: { fontFamily: 'Cairo-Medium', fontSize: 13, color: '#38BDF8' },
  signupLink: {
    alignItems: 'center',
    paddingVertical: 16,
    marginTop: 8,
  },
  signupLinkText: {
    fontFamily: 'Cairo-Medium',
    fontSize: 14,
    color: '#F3CA63',
  },
});
