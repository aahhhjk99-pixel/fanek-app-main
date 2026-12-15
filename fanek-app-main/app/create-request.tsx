import { useState, useEffect } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import {
  View, Text, StyleSheet, ScrollView, TextInput, ActivityIndicator, Alert, Platform,
} from 'react-native';
import { AppButton } from '@/components/AppButton';
import { ChevronLeft, MapPin, ShieldCheck, Sparkles, Wrench, AlertCircle } from 'lucide-react-native';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/lib/toast';
import { getServiceIcon } from '@/components/ServiceIcon';
import { CURRENCY, PROMO_CUSTOMER_DISCOUNT, BRAND_NAME, BRAND_LOGO } from '@/lib/constants';
import type { Service } from '@/types/database';
import * as Location from 'expo-location';
import { normalizeCoord } from '@/lib/geo';

export default function CreateRequestScreen() {
  const { serviceId } = useLocalSearchParams<{ serviceId: string }>();
  const { profile } = useAuth();
  const { colors } = useTheme();
  const { show } = useToast();

  const [service, setService] = useState<Service | null>(null);
  const [loadingService, setLoadingService] = useState(true);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [searchStatusText, setSearchStatusText] = useState('اطلب الآن');
  const [searchSeconds, setSearchSeconds] = useState(0);
  const [address, setAddress] = useState(profile?.location_address || '');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    profile?.location_lat && profile?.location_lng
      ? { lat: profile.location_lat, lng: profile.location_lng }
      : null
  );
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    const fetchService = async () => {
      if (!serviceId) {
        setLoadingService(false);
        return;
      }
      const { data, error } = await supabase
        .from('services')
        .select('*')
        .eq('id', serviceId)
        .maybeSingle();

      if (!error && data) {
        setService(data as Service);
      }
      setLoadingService(false);
    };

    fetchService();
  }, [serviceId]);

  // جلب GPS على الويب عند فتح الصفحة (مهم لدقة موقع الطلب)
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {},
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
  }, []);

  const refreshGps = async () => {
    setLocating(true);
    try {
      if (Platform.OS !== 'web') {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          show('يلزم السماح بالموقع لتحديد مكانك الحالي', 'error');
          return;
        }
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        try {
          const places = await Location.reverseGeocodeAsync({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          });
          if (places?.[0]) {
            const p = places[0];
            const line = [p.street, p.district, p.city, p.region].filter(Boolean).join('، ');
            if (line) setAddress(line);
          }
        } catch {}
        show('تم تحديث موقعك الحالي', 'success');
      } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
        await new Promise<void>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
              show('تم تحديث موقعك الحالي من الجهاز', 'success');
              resolve();
            },
            (err) => reject(err),
            { enableHighAccuracy: true, timeout: 15000 },
          );
        });
      } else {
        show('تعذر قراءة الموقع من المتصفح. اكتب العنوان يدوياً بدقة.', 'error');
      }
    } catch (e: any) {
      show(e.message || 'تعذر الحصول على الموقع', 'error');
    } finally {
      setLocating(false);
    }
  };

  const handleOrderSubmit = async () => {
    if (!profile) {
      show('يرجى تسجيل الدخول أولاً', 'error');
      return;
    }
    if (!service) {
      show('الخدمة المطلوبة غير متوفرة', 'error');
      return;
    }
    if (submitting) return;

    setSubmitting(true);
    setSearchSeconds(45);
    setSearchStatusText('جاري البحث عن فني قريب... 45ث');

    try {
      let customerLat = coords?.lat ?? profile.location_lat ?? null;
      let customerLng = coords?.lng ?? profile.location_lng ?? null;

      if ((customerLat == null || customerLng == null) && Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.geolocation) {
        try {
          const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: true,
              timeout: 12000,
            });
          });
          customerLat = pos.coords.latitude;
          customerLng = pos.coords.longitude;
          setCoords({ lat: customerLat, lng: customerLng });
        } catch {
          // يُعالج بالتحقق أدناه
        }
      }

      if (customerLat == null || customerLng == null) {
        show('فعّل الموقع أو اضغط تحديث الموقع قبل إرسال الطلب حتى يصل الفني للمكان الصحيح', 'error');
        setSubmitting(false);
        setSearchSeconds(0);
        setSearchStatusText('اطلب الآن');
        return;
      }

      const normalized = normalizeCoord(Number(customerLat), Number(customerLng));
      if (!normalized) {
        show('تعذر قراءة إحداثيات صحيحة. فعّل GPS ثم حدّث الموقع.', 'error');
        setSubmitting(false);
        setSearchSeconds(0);
        setSearchStatusText('اطلب الآن');
        return;
      }
      customerLat = normalized.lat;
      customerLng = normalized.lng;
      setCoords({ lat: customerLat, lng: customerLng });

      const orderAddress = (address || '').trim() || profile.location_address || 'موقع محدد على الخريطة';
      const orderDescription = description.trim() || `طلب خدمة: ${service.name}`;

      try {
        await supabase
          .from('profiles')
          .update({
            location_lat: customerLat,
            location_lng: customerLng,
            location_address: orderAddress,
          } as any)
          .eq('id', profile.id);
      } catch {
        // غير حرج
      }

      // إنشاء الطلب بحالة new — الفني يقبله يدوياً (لا تعيين تلقائي)
      const { data: rpcResult, error: rpcError } = await supabase.rpc('create_order', {
        p_service_id: service.id,
        p_customer_lat: customerLat,
        p_customer_lng: customerLng,
        p_address: orderAddress,
        p_description: orderDescription,
        p_max_distance_km: 35.0,
      });

      const rpcMsg = ((rpcResult as any)?.message || rpcError?.message || '') as string;
      if (rpcMsg.includes('طلب نشط')) {
        show(rpcMsg || 'لديك طلب نشط بالفعل', 'error');
        const { data: activeOrders } = await supabase
          .from('orders')
          .select('id')
          .eq('customer_id', profile.id)
          .not('status', 'in', '("completed","cancelled")')
          .limit(1);
        if (activeOrders?.[0]?.id) router.replace(`/order/${activeOrders[0].id}` as any);
        setSubmitting(false);
        setSearchSeconds(0);
        setSearchStatusText('اطلب الآن');
        return;
      }

      if (rpcError || !(rpcResult as any)?.success || !(rpcResult as any)?.order_id) {
        throw new Error(rpcMsg || 'تعذر إنشاء الطلب. حاول مرة أخرى.');
      }

      const orderId = (rpcResult as any).order_id as string;

      // عدّاد 45 ثانية: ننتظر قبول فني (موافقة يدوية) — بدون تعيين تلقائي
      const deadline = Date.now() + 45_000;
      let accepted = false;

      while (Date.now() < deadline) {
        const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
        setSearchSeconds(left);
        setSearchStatusText(`جاري البحث عن فني قريب... ${left}ث`);

        const { data: row } = await supabase
          .from('orders')
          .select('id, status, technician_id')
          .eq('id', orderId)
          .maybeSingle();

        if (row && row.technician_id && row.status !== 'new' && row.status !== 'cancelled') {
          accepted = true;
          break;
        }
        if (row?.status === 'cancelled') break;

        await new Promise((r) => setTimeout(r, 1000));
      }

      if (accepted) {
        show('تم قبول الطلب من فني — جاري فتح التفاصيل', 'success');
        router.replace(`/order/${orderId}` as any);
        return;
      }

      // انتهى الوقت بدون قبول — إلغاء الطلب وإبلاغ الزبون
      try {
        await supabase.rpc('cancel_order', {
          p_order_id: orderId,
          p_reason: 'انتهى وقت البحث دون توفر فني يقبل الطلب',
        });
      } catch {
        await supabase
          .from('orders')
          .update({ status: 'cancelled' } as any)
          .eq('id', orderId)
          .eq('status', 'new');
      }

      Alert.alert(
        'لا يتوفر فنيون الآن',
        'لم يتم العثور على فني متاح يقبل الطلب خلال 45 ثانية. حاول في المرة القادمة.',
      );
      show('حاول في المرة القادمة لعدم توفر فنيين حالياً', 'error');
      setSubmitting(false);
      setSearchSeconds(0);
      setSearchStatusText('اطلب الآن');
    } catch (err: any) {
      show(err.message || 'حدث خطأ أثناء معالجة الطلب', 'error');
      setSubmitting(false);
      setSearchSeconds(0);
      setSearchStatusText('اطلب الآن');
    }
  };

  if (loadingService) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const IconComponent = service ? getServiceIcon(service.icon) : Wrench;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.headerTitle, { color: colors.text }]}>طلب خدمة</Text>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        {/* Service Card Preview */}
        {service && (
          <View style={[styles.serviceCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
            <View style={[styles.serviceIconBox, { backgroundColor: colors.iconBg }]}>
              <IconComponent color={colors.primary} size={26} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.serviceName, { color: colors.text }]} numberOfLines={2}>
                {service.name}
              </Text>
              <Text style={[styles.servicePrice, { color: colors.subtext }]}>يُحدد بعد معاينة الفني</Text>
            </View>
            <View style={[styles.warrantyBadge, { backgroundColor: colors.success + '15' }]}>
              <ShieldCheck color={colors.success} size={14} />
              <Text style={[styles.warrantyText, { color: colors.success }]}>ضمان 3 أيام</Text>
            </View>
          </View>
        )}

        {/* First Order Promo Banner */}
        {!profile?.promo_discount_used && (
          <View style={[styles.promoBanner, { backgroundColor: colors.promoBg, borderColor: colors.promoBorder }]}>
            <Sparkles color={colors.accent} size={20} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.promoTitle, { color: colors.promoTitle }]}>خصم أول طلب</Text>
              <Text style={[styles.promoDesc, { color: colors.promoText }]}>
                سيتم تطبيق خصم {PROMO_CUSTOMER_DISCOUNT} {CURRENCY} على أول صيانة لك مع {BRAND_NAME}
              </Text>
            </View>
          </View>
        )}

        {/* Location Section */}
        <View style={[styles.section, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <View style={styles.sectionRow}>
            <MapPin color={colors.primary} size={20} />
            <Text style={[styles.sectionTitle, { color: colors.text }]}>موقعك الحالي</Text>
          </View>
          <TextInput
                underlineColorAndroid="transparent"
            style={[styles.addressInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]}
            value={address}
            onChangeText={setAddress}
            placeholder="أدخل عنوان الموقع بدقة (المدينة، الحي، شارع...)"
            placeholderTextColor={colors.subtext}
            textAlign="right"
          />
        </View>

        {/* Problem Description Section */}
        <View style={[styles.section, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 8 }]}>وصف المشكلة أو العطل (اختياري)</Text>
          <TextInput
                underlineColorAndroid="transparent"
            style={[styles.descInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]}
            value={description}
            onChangeText={setDescription}
            placeholder="اكتب تفاصيل العطل أو ملاحظات إضافية للفني..."
            placeholderTextColor={colors.subtext}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
            textAlign="right"
          />
        </View>
      </ScrollView>

      {/* Footer Submit Button */}
      <View style={[styles.footer, { backgroundColor: colors.headerBg, borderTopColor: colors.border }]}>
        <AppButton
          style={[styles.submitBtn, { backgroundColor: colors.primary }, submitting && { opacity: 0.8 }]}
          onPress={handleOrderSubmit}
          disabled={submitting}
        >
          {submitting ? (
            <View style={styles.submittingRow}>
              <ActivityIndicator color="#fff" size="small" />
              <Text style={styles.submitBtnText}>{searchStatusText}</Text>
            </View>
          ) : (
            <Text style={styles.submitBtnText}>اطلب الآن</Text>
          )}
        </AppButton>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { paddingTop: 50, paddingBottom: 16, paddingHorizontal: 16, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { padding: 4 },
  headerTitle: { fontFamily: 'Cairo-Bold', fontSize: 18 },
  body: { padding: 16, paddingBottom: 100 },
  serviceCard: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1 },
  serviceIconBox: { width: 48, height: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  serviceName: { fontFamily: 'Cairo-Bold', fontSize: 15, textAlign: 'right', marginBottom: 2 },
  servicePrice: { fontFamily: 'Cairo-Regular', fontSize: 12, textAlign: 'right' },
  warrantyBadge: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  warrantyText: { fontFamily: 'Cairo-Medium', fontSize: 11 },
  promoBanner: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, borderRadius: 14, padding: 14, marginBottom: 16, borderWidth: 1 },
  promoTitle: { fontFamily: 'Cairo-Bold', fontSize: 13, textAlign: 'right' },
  promoDesc: { fontFamily: 'Cairo-Regular', fontSize: 11, marginTop: 2, textAlign: 'right' },
  section: { borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1 },
  sectionRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginBottom: 10 },
  sectionTitle: { fontFamily: 'Cairo-Bold', fontSize: 14, textAlign: 'right' },
  addressInput: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontFamily: 'Cairo-Regular', fontSize: 14, borderWidth: 1 },
  descInput: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontFamily: 'Cairo-Regular', fontSize: 14, borderWidth: 1, minHeight: 100 },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 16, borderTopWidth: 1 },
  submitBtn: { borderRadius: 14, paddingVertical: 16, alignItems: 'center', justifyContent: 'center' },
  submittingRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  submitBtnText: { fontFamily: 'Cairo-Bold', fontSize: 15, color: '#fff' },
});
