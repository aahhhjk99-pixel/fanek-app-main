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
  Dimensions,
} from 'react-native';
import { AppButton } from '@/components/AppButton';
import { AppInput } from '@/components/AppInput';
import { LinearGradient } from 'expo-linear-gradient';
import { Phone, Eye, EyeOff, Wrench } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '@/lib/theme-context';
import { useToast } from '@/lib/toast';
import { BRAND_NAME, BRAND_LOGO } from '@/lib/constants';
import { getAuthEmailForPhone, getAuthEmailCandidatesForPhone, isValidLibyaPhone } from '@/lib/phone';

const REMEMBERED_PHONE_KEY = 'fanek.remembered_phone';
const { height: SCREEN_H } = Dimensions.get('window');

export default function LoginScreen() {
  const { colors, mode } = useTheme();
  const { show } = useToast();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const sheetY = useRef(new Animated.Value(40)).current;
  const sheetOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.85)).current;
  const logoFloat = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(sheetY, { toValue: 0, friction: 10, tension: 50, useNativeDriver: true }),
      Animated.timing(sheetOpacity, { toValue: 1, duration: 480, useNativeDriver: true }),
      Animated.spring(logoScale, { toValue: 1, friction: 6, tension: 40, useNativeDriver: true }),
    ]).start();

    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(logoFloat, {
          toValue: 1,
          duration: 2000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(logoFloat, {
          toValue: 0,
          duration: 2000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    floatLoop.start();

    AsyncStorage.getItem(REMEMBERED_PHONE_KEY)
      .then((saved) => {
        if (saved) setPhone(saved);
      })
      .catch(() => {});

    return () => floatLoop.stop();
  }, []);

  const handleLogin = async () => {
    setError('');
    if (!phone.trim() || !password.trim()) {
      const msg = 'الرجاء إدخال رقم الهاتف وكلمة المرور';
      setError(msg);
      show(msg, 'error');
      return;
    }
    if (!isValidLibyaPhone(phone)) {
      const msg = 'رقم الهاتف غير صالح. استخدم صيغة ليبية صحيحة';
      setError(msg);
      show(msg, 'error');
      return;
    }

    setLoading(true);
    try {
      const candidates = getAuthEmailCandidatesForPhone(phone);
      let lastError: string | null = null;
      let signedIn = false;

      for (const email of candidates) {
        const { data, error: authError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (!authError && data?.user) {
          signedIn = true;
          break;
        }
        lastError = authError?.message || lastError;
        // توقف مبكراً إذا كانت المشكلة ليست "بيانات خاطئة" (مثلاً شبكة)
        if (authError && !/invalid|credentials|email|password|user/i.test(authError.message || '')) {
          break;
        }
      }

      if (!signedIn) {
        const friendly =
          lastError && /invalid login credentials/i.test(lastError)
            ? 'رقم الهاتف أو كلمة المرور غير صحيحة. تأكد من الرقم الليبي وكلمة المرور، أو أنشئ حساباً جديداً.'
            : lastError || 'فشل تسجيل الدخول';
        throw new Error(friendly);
      }

      if (rememberMe) {
        await AsyncStorage.setItem(REMEMBERED_PHONE_KEY, phone.trim()).catch(() => {});
      } else {
        await AsyncStorage.removeItem(REMEMBERED_PHONE_KEY).catch(() => {});
      }

      setTimeout(() => {
        setLoading(false);
        router.replace('/(tabs)');
      }, 120);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'حدث خطأ أثناء تسجيل الدخول';
      setError(msg);
      show(msg, 'error');
      setLoading(false);
    }
  };

  const floatY = logoFloat.interpolate({ inputRange: [0, 1], outputRange: [0, -8] });

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* هيدر ملون مستوحى من حركة الدخول في الفيديو */}
        <LinearGradient
          colors={['#2563EB', '#1D4ED8', '#1E3A8A']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Animated.View
            style={[
              styles.heroArt,
              {
                transform: [{ translateY: floatY }, { scale: logoScale }],
              },
            ]}
          >
            <View style={styles.heroCircle}>
              <Image
                source={require('../../assets/images/icon.png')}
                style={styles.heroIcon}
                resizeMode="contain"
              />
            </View>
            <Text style={styles.heroBrand}>
              {BRAND_NAME} {BRAND_LOGO}
            </Text>
            <Text style={styles.heroTagline}>فنيون محترفون يصلون لباب بيتك</Text>
          </Animated.View>
        </LinearGradient>

        {/* ورقة النموذج */}
        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.cardBg,
              opacity: sheetOpacity,
              transform: [{ translateY: sheetY }],
            },
          ]}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.sheetBody}
          >
            <Text style={[styles.welcome, { color: colors.text }]}>مرحباً بعودتك</Text>
            <Text style={[styles.welcomeSub, { color: colors.subtext }]}>
              سجّل دخولك برقم هاتفك الليبي
            </Text>

            {/* الهاتف */}
            <Text style={[styles.label, { color: colors.subtext }]}>رقم الهاتف</Text>
            <View
              style={[
                styles.inputWrap,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: error ? colors.error : colors.inputBorder,
                },
              ]}
            >
              <Phone color={colors.primary} size={18} style={styles.inputIconStart} />
              <TextInput
                style={[styles.input, { color: colors.text }, Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as any) : null]}
                value={phone}
                onChangeText={setPhone}
                placeholder="09xxxxxxxx"
                placeholderTextColor={colors.subtext}
                keyboardType="phone-pad"
                textAlign="right"
                autoCapitalize="none"
                underlineColorAndroid="transparent"
                selectionColor={colors.primary}
              />
            </View>

            {/* كلمة المرور — مساحة كافية لأيقونة العين */}
            <Text style={[styles.label, { color: colors.subtext }]}>كلمة المرور</Text>
            <View
              style={[
                styles.inputWrap,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: error ? colors.error : colors.inputBorder,
                },
              ]}
            >
              <AppButton
                onPress={() => setPasswordVisible((v) => !v)}
                style={styles.eyeBtn}
                accessibilityLabel={passwordVisible ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
              >
                {passwordVisible ? (
                  <EyeOff color={colors.subtext} size={20} />
                ) : (
                  <Eye color={colors.subtext} size={20} />
                )}
              </AppButton>
              <TextInput
                style={[styles.input, styles.inputWithEye, { color: colors.text }, Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as any) : null]}
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={colors.subtext}
                secureTextEntry={!passwordVisible}
                textAlign="right"
                underlineColorAndroid="transparent"
                selectionColor={colors.primary}
              />
            </View>

            <View style={styles.rowBetween}>
              <AppButton onPress={() => router.push('/(auth)/forgot-password' as any)}>
                <Text style={[styles.link, { color: colors.primary }]}>نسيت كلمة المرور؟</Text>
              </AppButton>
              <AppButton
                onPress={() => setRememberMe((v) => !v)}
                style={styles.rememberRow}
              >
                <View
                  style={[
                    styles.checkbox,
                    {
                      borderColor: colors.primary,
                      backgroundColor: rememberMe ? colors.primary : 'transparent',
                    },
                  ]}
                >
                  {rememberMe ? <Text style={styles.checkMark}>✓</Text> : null}
                </View>
                <Text style={[styles.rememberText, { color: colors.subtext }]}>تذكرني</Text>
              </AppButton>
            </View>

            {error ? (
              <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>
            ) : null}

            <AppButton
              variant="primary"
              loading={loading}
              onPress={handleLogin}
              style={styles.loginBtn}
              accessibilityLabel="تسجيل الدخول"
            >
              {loading ? null : <Text style={styles.loginBtnText}>تسجيل الدخول</Text>}
            </AppButton>

            <View style={styles.dividerRow}>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <Text style={[styles.dividerText, { color: colors.subtext }]}>أو</Text>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
            </View>

            <AppButton
              variant="outline"
              onPress={() => router.push('/(auth)/customer-signup' as any)}
              style={styles.secondaryBtn}
            >
              <Text style={[styles.secondaryBtnText, { color: colors.primary }]}>
                إنشاء حساب زبون
              </Text>
            </AppButton>

            <AppButton
              variant="secondary"
              onPress={() => router.push('/(auth)/technician-signup' as any)}
              style={[styles.secondaryBtn, { marginTop: 10 }]}
            >
              <Wrench color={colors.accent} size={16} style={{ marginLeft: 8 }} />
              <Text style={[styles.secondaryBtnText, { color: colors.text }]}>
                تسجيل كفني
              </Text>
            </AppButton>
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  hero: {
    height: Math.min(SCREEN_H * 0.34, 280),
    paddingTop: Platform.OS === 'ios' ? 54 : 36,
    paddingHorizontal: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroArt: { alignItems: 'center' },
  heroCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    borderWidth: 2,
    borderColor: 'rgba(229,184,75,0.55)',
  },
  heroIcon: { width: 52, height: 52 },
  heroBrand: {
    fontFamily: 'Cairo-Bold',
    fontSize: 26,
    color: '#fff',
    textAlign: 'center',
  },
  heroTagline: {
    fontFamily: 'Cairo-Regular',
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
    textAlign: 'center',
    marginTop: 4,
  },
  sheet: {
    flex: 1,
    marginTop: -28,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 8,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.08,
        shadowRadius: 12,
      },
      android: { elevation: 8 },
    }),
  },
  sheetBody: {
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: 40,
  },
  welcome: {
    fontFamily: 'Cairo-Bold',
    fontSize: 22,
    textAlign: 'right',
    marginBottom: 4,
  },
  welcomeSub: {
    fontFamily: 'Cairo-Regular',
    fontSize: 13,
    textAlign: 'right',
    marginBottom: 22,
  },
  label: {
    fontFamily: 'Cairo-Medium',
    fontSize: 13,
    textAlign: 'right',
    marginBottom: 6,
  },
  inputWrap: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    marginBottom: 14,
    minHeight: 52,
    paddingHorizontal: 12,
  },
  inputIconStart: {
    marginLeft: 8,
  },
  input: {
    flex: 1,
    fontFamily: 'Cairo-Regular',
    fontSize: 15,
    paddingVertical: 12,
    textAlign: 'right',
  },
  inputWithEye: {
    paddingLeft: 44,
  },
  eyeBtn: {
    position: 'absolute',
    left: 10,
    top: 0,
    bottom: 0,
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  rowBetween: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  rememberRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: { color: '#fff', fontSize: 12, fontWeight: '700' },
  rememberText: { fontFamily: 'Cairo-Regular', fontSize: 13 },
  link: { fontFamily: 'Cairo-Medium', fontSize: 13 },
  errorText: {
    fontFamily: 'Cairo-Regular',
    fontSize: 13,
    textAlign: 'right',
    marginBottom: 10,
  },
  loginBtn: {
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
  },
  loginBtnText: {
    color: '#fff',
    fontFamily: 'Cairo-Bold',
    fontSize: 16,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 18,
    gap: 10,
  },
  divider: { flex: 1, height: 1 },
  dividerText: { fontFamily: 'Cairo-Regular', fontSize: 12 },
  secondaryBtn: {
    borderRadius: 14,
    paddingVertical: 13,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontFamily: 'Cairo-Bold',
    fontSize: 14,
  },
});
