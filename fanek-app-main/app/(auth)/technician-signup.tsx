import { useState } from 'react';
import { router } from 'expo-router';
import {
  View, Text, StyleSheet, ScrollView, TextInput, Image,
  Platform, Linking,
} from 'react-native';
import { AppButton } from '@/components/AppButton';
import { ChevronRight, Phone, MapPin, Check, MessageCircle } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { CURRENCY, PROMO_TECHNICIAN_BONUS, COMMISSION_RATE, TERMS_TEXT, BRAND_NAME, BRAND_LOGO, SERVICE_CATEGORIES } from '@/lib/constants';
import { useTheme } from '@/lib/theme-context';
import * as Location from 'expo-location';
import { getAuthEmailForPhone, isValidLibyaPhone, normalizeLibyaPhone } from '@/lib/phone';

const ADMIN_WHATSAPP = '218930656956';

export default function TechnicianSignupScreen() {
  const { colors } = useTheme();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [specialty, setSpecialty] = useState('');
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
          () => setError('تعذر الحصول على الموقع'),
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
    if (!specialty) { setError('الرجاء اختيار التخصص'); return; }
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
            role: 'technician',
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
        role: 'technician',
        location_lat: lat,
        location_lng: lng,
        location_address: address,
        id_photo_url: null,
        work_photos: [],
        verification_status: 'pending',
        technician_status: 'offline',
        specialty,
      });

      if (profileError) throw new Error(profileError.message);

      const { error: walletError } = await supabase.rpc('initialize_technician_wallet');
      if (walletError) throw new Error(walletError.message);

      router.replace('/identity-verify' as any);
    } catch (err: any) {
      setError(err.message || 'حدث خطأ أثناء إنشاء الحساب');
    } finally {
      setLoading(false);
    }
  };

  if (showTerms) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bg }]}>
        <View style={styles.termsHeader}>
          <AppButton onPress={() => setShowTerms(false)} style={styles.backBtn}>
            <ChevronRight color={colors.text} size={24} />
          </AppButton>
          <Text style={styles.termsTitle}>الشروط والأحكام</Text>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.termsBody}>
          <Text style={[styles.termsText, { color: colors.text }]}>{TERMS_TEXT}</Text>
          <AppButton
            style={[styles.agreeBtn, agreed && styles.agreeBtnActive]}
            onPress={() => { setAgreed(true); setShowTerms(false); }}
          >
            <Check color={colors.text} size={20} />
            <Text style={styles.agreeBtnText}>موافق على الشروط</Text>
          </AppButton>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {/* التدرج الذهبي مع البرونزي النحاسي للفني */}
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} style={styles.backBtn}>
          <ChevronRight color={colors.text} size={24} />
        </AppButton>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Image source={require('../../assets/images/icon.png')} style={{ width: 28, height: 28 }} resizeMode="contain" />
          <Text style={[styles.headerTitle, { color: colors.text }]}>{BRAND_NAME} {BRAND_LOGO}</Text>
        </View>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <Text style={[styles.pageTitle, { color: colors.text }]}>تسجيل فني جديد</Text>
        
        <View style={[styles.promoCard, { backgroundColor: colors.promoBg, borderColor: colors.accent }]}>
          <Text style={[styles.promoTitle, { color: colors.accent }]}>عرض الانطلاق للفنيين!</Text>
          <Text style={[styles.promoDesc, { color: colors.promoText }]}>
            {PROMO_TECHNICIAN_BONUS} {CURRENCY} رصيد مجاني عند التوثيق • عمولة المنصة {COMMISSION_RATE}%
          </Text>
        </View>

        <View style={styles.inputGroup}>
          <Text style={[styles.label, { color: colors.text }]}>الاسم الكامل</Text>
          <TextInput
                underlineColorAndroid="transparent"
            style={[styles.input, { backgroundColor: colors.cardBg, color: colors.text, borderColor: colors.inputBorder }]}
            value={fullName}
            onChangeText={setFullName}
            placeholder="أدخل اسمك الكامل"
            placeholderTextColor={colors.subtext}
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={[styles.label, { color: colors.text }]}>رقم الهاتف</Text>
          <View style={[styles.phoneInput, { backgroundColor: colors.cardBg, borderColor: colors.inputBorder }]}>
            <Phone color={colors.subtext} size={20} style={{ marginLeft: 8 }} />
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
            style={[styles.input, { backgroundColor: colors.cardBg, color: colors.text, borderColor: colors.inputBorder }]}
            value={password}
            onChangeText={setPassword}
            placeholder="6 أحرف على الأقل"
            placeholderTextColor={colors.subtext}
            secureTextEntry
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={[styles.label, { color: colors.text }]}>التخصص</Text>
          <View style={styles.categoriesGrid}>
            {SERVICE_CATEGORIES.map((cat) => (
              <AppButton
                key={cat.id}
                style={[
                  styles.categoryChip,
                  { backgroundColor: colors.chipBg, borderColor: colors.border },
                  specialty === cat.id && { backgroundColor: '#D4AF37', borderColor: colors.accent },
                ]}
                onPress={() => setSpecialty(cat.id)}
              >
                <Text style={[styles.categoryText, { color: colors.chipText }, specialty === cat.id && { color: colors.bg }]}>
                  {cat.name}
                </Text>
              </AppButton>
            ))}
          </View>
        </View>

        <View style={styles.inputGroup}>
          <Text style={[styles.label, { color: colors.text }]}>الموقع الجغرافي</Text>
          <AppButton
            style={[styles.locationBtn, { backgroundColor: colors.cardBg, borderColor: colors.inputBorder }]}
            onPress={getLocation}
          >
            <MapPin color={lat ? colors.accent : colors.subtext} size={20} />
            <Text style={[styles.locationText, { color: colors.text }]} numberOfLines={1}>
              {lat ? address : 'اضغط لتحديد موقعك'}
            </Text>
          </AppButton>
        </View>

        <View style={[styles.whatsappCard, { backgroundColor: colors.cardBg, borderColor: colors.accent }]}>
          <View style={styles.whatsappHeader}>
            <MessageCircle color={colors.accent} size={22} />
            <Text style={[styles.whatsappTitle, { color: colors.text }]}>إرسال وثائق التوثيق والصور عبر الواتساب</Text>
          </View>
          <Text style={[styles.whatsappDesc, { color: colors.subtext }]}>
            لإتمام توثيق حسابك، يرجى إرسال صورة الهوية الوطنية وصور أعمالك السابقة مباشرة إلى إدارة التطبيق عبر الواتساب بعد إنشاء الحساب:
          </Text>
          <AppButton
            style={styles.whatsappBtn}
            onPress={() => {
              const formattedPhone = ADMIN_WHATSAPP.replace(/[^0-9]/g, '');
              const message = encodeURIComponent(`أهلاً إدارة ${BRAND_NAME}، أرغب في إرسال الوثائق والصور الخاصة بتسجيل حسابي كفني (الاسم: ${fullName || 'فني جديد'} - الهاتف: ${phone || 'غير مدخل'}).`);
              Linking.openURL(`https://wa.me/${formattedPhone}?text=${message}`);
            }}
          >
            <MessageCircle color={colors.text} size={18} />
            <Text style={styles.whatsappBtnText}>إرسال الوثائق عبر الواتساب ({ADMIN_WHATSAPP})</Text>
          </AppButton>
        </View>

        <AppButton style={styles.termsRow} onPress={() => setShowTerms(true)}>
          <View style={[styles.checkbox, agreed && [styles.checkboxActive, { backgroundColor: '#D4AF37', borderColor: colors.accent }]]}>
            {agreed && <Check color={colors.text} size={16} />}
          </View>
          <Text style={[styles.termsTextSmall, { color: colors.text }]}>
            أوافق على شروط العمل والعمولة ({COMMISSION_RATE}%)
          </Text>
        </AppButton>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <AppButton
          style={[styles.signupBtn, { backgroundColor: '#D4AF37' }, loading && styles.signupBtnDisabled]}
          onPress={handleSignup}
          disabled={loading}
        >
          <Text style={styles.signupBtnText}>
            {loading ? 'جاري الإنشاء...' : 'إنشاء الحساب وانتظار المراجعة'}
          </Text>
        </AppButton>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 50,
    paddingBottom: 20,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: { padding: 4 },
  headerTitle: {
    fontFamily: 'Cairo-Bold',
    fontSize: 18,
    color: '#000',
  },
  pageTitle: {
    fontFamily: 'Cairo-Bold',
    fontSize: 24,
    marginBottom: 16,
    marginTop: 8,
  },
  body: { padding: 24, paddingBottom: 40 },
  promoCard: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 24,
    borderWidth: 1,
  },
  promoTitle: {
    fontFamily: 'Cairo-Bold',
    fontSize: 16,
    marginBottom: 4,
  },
  promoDesc: {
    fontFamily: 'Cairo-Regular',
    fontSize: 14,
  },
  inputGroup: { marginBottom: 20 },
  label: {
    fontFamily: 'Cairo-Medium',
    fontSize: 14,
    marginBottom: 8,
  },
  input: {
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontFamily: 'Cairo-Regular',
    fontSize: 16,
    borderWidth: 1,
  },
  phoneInput: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
  },
  phoneField: {
    flex: 1,
    fontFamily: 'Cairo-Regular',
    fontSize: 16,
    textAlign: 'left',
  },
  categoriesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryChip: {
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
  },
  categoryText: {
    fontFamily: 'Cairo-Medium',
    fontSize: 13,
  },
  locationBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    gap: 10,
  },
  locationText: {
    fontFamily: 'Cairo-Regular',
    fontSize: 15,
    flex: 1,
  },
  whatsappCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    marginBottom: 20,
  },
  whatsappHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  whatsappTitle: {
    fontFamily: 'Cairo-Bold',
    fontSize: 14,
  },
  whatsappDesc: {
    fontFamily: 'Cairo-Regular',
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 12,
  },
  whatsappBtn: {
    backgroundColor: '#D4AF37',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  whatsappBtnText: {
    fontFamily: 'Cairo-Bold',
    fontSize: 14,
    color: '#000',
  },
  termsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 },
  checkbox: {
    width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: '#d1d5db',
    justifyContent: 'center', alignItems: 'center',
  },
  checkboxActive: {},
  termsTextSmall: { fontFamily: 'Cairo-Regular', fontSize: 14 },
  errorText: { fontFamily: 'Cairo-Regular', fontSize: 14, color: '#ef4444', marginBottom: 16, textAlign: 'center' },
  signupBtn: { borderRadius: 16, paddingVertical: 16, alignItems: 'center' },
  signupBtnDisabled: { opacity: 0.6 },
  signupBtnText: { fontFamily: 'Cairo-Bold', fontSize: 16, color: '#000' },
  termsHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, paddingTop: 50, backgroundColor: '#B45309',
  },
  termsTitle: { fontFamily: 'Cairo-Bold', fontSize: 20, color: '#fff' },
  termsBody: { padding: 24, paddingBottom: 40 },
  termsText: { fontFamily: 'Cairo-Regular', fontSize: 15, lineHeight: 26 },
  agreeBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#9ca3af', borderRadius: 16, paddingVertical: 16, marginTop: 24,
  },
  agreeBtnActive: { backgroundColor: '#D4AF37' },
  agreeBtnText: { fontFamily: 'Cairo-Bold', fontSize: 16, color: '#000' },
});