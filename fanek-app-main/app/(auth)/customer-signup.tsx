import { useState } from 'react';
import { router } from 'expo-router';
import {
  View, Text, StyleSheet, ScrollView, TextInput, Platform, StatusBar, Image,
} from 'react-native';
import { AppButton } from '@/components/AppButton';
import { ChevronRight, Phone, MapPin, Check } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { CURRENCY, PROMO_CUSTOMER_DISCOUNT, TERMS_TEXT, BRAND_NAME, BRAND_LOGO } from '@/lib/constants';
import { useTheme } from '@/lib/theme-context';
import * as Location from 'expo-location';
import { getAuthEmailForPhone, isValidLibyaPhone, normalizeLibyaPhone } from '@/lib/phone';
import { Radius, Space, Typography } from '@/lib/design-system';

export default function CustomerSignupScreen() {
  const { colors, mode } = useTheme();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [address, setAddress] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const getLocation = async () => {
    try {
      if (Platform.OS !== 'web') {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== Location.PermissionStatus.GRANTED) {
          setError('يجب السماح باستخدام الموقع لإكمال التسجيل');
          return;
        }
        const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        setLat(current.coords.latitude);
        setLng(current.coords.longitude);
        setAddress(`${current.coords.latitude.toFixed(4)}, ${current.coords.longitude.toFixed(4)}`);
      } else if (typeof navigator !== 'undefined' && navigator?.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setLat(pos.coords.latitude);
            setLng(pos.coords.longitude);
            setAddress(`${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`);
          },
          () => setError('تعذر الحصول على الموقع. تأكد من تفعيل GPS'),
          { enableHighAccuracy: true, timeout: 10000 }
        );
      } else {
        setError('تعذر الوصول إلى خدمة الموقع');
      }
    } catch {
      setError('تعذر الحصول على موقعك الحالي');
    }
  };

  const handleSignup = async () => {
    setError('');
    if (!fullName.trim()) { setError('الرجاء إدخال الاسم الكامل'); return; }
    if (!isValidLibyaPhone(phone)) { setError('الرجاء إدخال رقم هاتف ليبي صحيح'); return; }
    if (!password.trim() || password.length < 6) { setError('كلمة المرور يجب أن تكون 6 أحرف على الأقل'); return; }
    if (!lat || !lng) { setError('الرجاء تحديد موقعك الجغرافي'); return; }
    if (!agreed) { setError('الرجاء الموافقة على الشروط والأحكام'); return; }

    setLoading(true);
    try {
      const normalizedPhone = normalizeLibyaPhone(phone);
      const email = getAuthEmailForPhone(normalizedPhone);

      const { data: authData, error: authError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            role: 'customer',
            full_name: fullName.trim(),
          },
        },
      });

      if (authError || !authData?.user) {
        throw new Error(authError?.message || 'فشل إنشاء الحساب');
      }

      const user = authData.user;
      const { error: profileError } = await supabase.from('profiles').insert({
        id: user.id,
        full_name: fullName.trim(),
        phone: normalizedPhone,
        role: 'customer',
        location_lat: lat,
        location_lng: lng,
        location_address: address,
      });

      if (profileError) throw new Error(profileError.message);
      router.replace('/(tabs)');
    } catch (err: any) {
      setError(err.message || 'حدث خطأ أثناء إنشاء الحساب');
    } finally {
      setLoading(false);
    }
  };

  if (showTerms) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bg }]}>
        <StatusBar barStyle={mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.headerBg} />
        <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
          <AppButton onPress={() => setShowTerms(false)} style={styles.backBtn}>
            <ChevronRight color={colors.text} size={24} />
          </AppButton>
          <Text style={[styles.headerTitle, { color: colors.text }]}>الشروط والأحكام</Text>
          <View style={{ width: 32 }} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.termsBody} showsVerticalScrollIndicator={false}>
          <Text style={[styles.termsText, { color: colors.text }]}>{TERMS_TEXT}</Text>
          <AppButton
            variant="primary"
            style={styles.agreeBtn}
            onPress={() => { setAgreed(true); setShowTerms(false); }}
          >
            <Check color="#fff" size={20} />
            <Text style={styles.agreeBtnText}>موافق على الشروط</Text>
          </AppButton>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <StatusBar barStyle={mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={colors.headerBg} />
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} style={styles.backBtn}>
          <ChevronRight color={colors.text} size={24} />
        </AppButton>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Image source={require('../../assets/images/icon.png')} style={{ width: 28, height: 28 }} resizeMode="contain" />
          <Text style={[styles.headerTitle, { color: colors.text }]}>{BRAND_NAME} {BRAND_LOGO}</Text>
        </View>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={[styles.pageTitle, { color: colors.text }]}>تسجيل زبون جديد</Text>

        <View style={[styles.promoCard, { backgroundColor: colors.promoBg, borderColor: colors.promoBorder }]}>
          <Text style={[styles.promoTitle, { color: colors.promoTitle }]}>عرض خاص!</Text>
          <Text style={[styles.promoDesc, { color: colors.promoText }]}>
            احصل على خصم {PROMO_CUSTOMER_DISCOUNT} {CURRENCY} على أول طلب صيانة
          </Text>
        </View>

        <View style={styles.inputGroup}>
          <Text style={[styles.label, { color: colors.text }]}>الاسم الكامل</Text>
          <TextInput
            underlineColorAndroid="transparent"
            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder, color: colors.text }]}
            value={fullName}
            onChangeText={setFullName}
            placeholder="أدخل اسمك الكامل"
            placeholderTextColor={colors.subtext}
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={[styles.label, { color: colors.text }]}>رقم الهاتف</Text>
          <View style={[styles.phoneInput, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder }]}>
            <Phone color={colors.primary} size={20} style={{ marginLeft: 8 }} />
            <TextInput
              underlineColorAndroid="transparent"
              style={[styles.phoneField, { color: colors.text }]}
              value={phone}
              onChangeText={setPhone}
              placeholder="091XXXXXXX"
              placeholderTextColor={colors.subtext}
              keyboardType="phone-pad"
            />
          </View>
        </View>

        <View style={styles.inputGroup}>
          <Text style={[styles.label, { color: colors.text }]}>كلمة المرور</Text>
          <TextInput
            underlineColorAndroid="transparent"
            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder, color: colors.text }]}
            value={password}
            onChangeText={setPassword}
            placeholder="6 أحرف على الأقل"
            placeholderTextColor={colors.subtext}
            secureTextEntry
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={[styles.label, { color: colors.text }]}>الموقع الجغرافي</Text>
          <AppButton
            style={[styles.locationBtn, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder }]}
            onPress={getLocation}
          >
            <MapPin color={lat ? colors.primary : colors.subtext} size={20} />
            <Text style={[styles.locationText, { color: colors.text }]} numberOfLines={1}>
              {lat ? address : 'اضغط لتحديد موقعك'}
            </Text>
          </AppButton>
        </View>

        <AppButton style={styles.termsRow} onPress={() => setShowTerms(true)}>
          <View style={[styles.checkbox, { borderColor: colors.border }, agreed && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
            {agreed && <Check color="#fff" size={16} strokeWidth={3} />}
          </View>
          <Text style={[styles.termsTextSmall, { color: colors.text }]}>أوافق على الشروط والأحكام</Text>
        </AppButton>

        {error ? <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text> : null}

        <AppButton
          variant="primary"
          style={[styles.signupBtn, loading && { opacity: 0.7 }]}
          onPress={handleSignup}
          disabled={loading}
          loading={loading}
        >
          <Text style={styles.signupBtnText}>
            {loading ? 'جاري الإنشاء...' : 'إنشاء الحساب'}
          </Text>
        </AppButton>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingTop: 50,
    paddingBottom: 16,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: { padding: 4, minWidth: 40 },
  headerTitle: { fontFamily: Typography.fontFamily.bold, fontSize: 18 },
  body: { padding: Space.xl, paddingBottom: 40 },
  pageTitle: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.size.xxl,
    textAlign: 'right',
    marginBottom: Space.lg,
  },
  promoCard: {
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Space.lg,
    marginBottom: Space.xl,
  },
  promoTitle: { fontFamily: Typography.fontFamily.bold, fontSize: 16, textAlign: 'right' },
  promoDesc: { fontFamily: Typography.fontFamily.regular, fontSize: 13, textAlign: 'right', marginTop: 4, lineHeight: 20 },
  inputGroup: { marginBottom: Space.lg },
  label: { fontFamily: Typography.fontFamily.medium, fontSize: 14, marginBottom: 8, textAlign: 'right' },
  input: {
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontFamily: Typography.fontFamily.regular,
    fontSize: 16,
    textAlign: 'right',
  },
  phoneInput: {
    borderWidth: 1,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  phoneField: {
    flex: 1,
    paddingVertical: 14,
    fontFamily: Typography.fontFamily.regular,
    fontSize: 16,
    textAlign: 'right',
  },
  locationBtn: {
    borderWidth: 1,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  locationText: { flex: 1, fontFamily: Typography.fontFamily.regular, fontSize: 14, textAlign: 'right' },
  termsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: Space.lg },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  termsTextSmall: { fontFamily: Typography.fontFamily.regular, fontSize: 14, flex: 1, textAlign: 'right' },
  errorText: { fontFamily: Typography.fontFamily.medium, fontSize: 13, textAlign: 'center', marginBottom: 12 },
  signupBtn: { minHeight: 52, borderRadius: Radius.md },
  signupBtnText: { color: '#fff', fontFamily: Typography.fontFamily.bold, fontSize: 16 },
  termsBody: { padding: Space.xl, paddingBottom: 40 },
  termsText: { fontFamily: Typography.fontFamily.regular, fontSize: 14, lineHeight: 24, textAlign: 'right' },
  agreeBtn: {
    marginTop: Space.xl,
    minHeight: 52,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  agreeBtnText: { color: '#fff', fontFamily: Typography.fontFamily.bold, fontSize: 15 },
});
