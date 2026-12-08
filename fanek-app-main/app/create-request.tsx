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
      } else {
        show('على الويب استخدم العنوان النصي أو سجّل الموقع من الملف الشخصي', 'error');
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

    setSubmitting(true);
    setSearchStatusText('جارٍ البحث عن أقرب فني وتثبيت الطلب...');

    try {
      const customerLat = coords?.lat ?? profile.location_lat ?? 32.8872;
      const customerLng = coords?.lng ?? profile.location_lng ?? 13.1913;
      const orderAddress = address || profile.location_address || 'طرابلس، ليبيا';
      const orderDescription = description.trim() || `طلب خدمة: ${service.name}`;

      // المسار المفضّل: RPC ذري
      const { data: rpcResult, error: rpcError } = await supabase.rpc('create_order', {
        p_service_id: service.id,
        p_customer_lat: customerLat,
        p_customer_lng: customerLng,
        p_address: orderAddress,
        p_description: orderDescription,
        p_max_distance_km: 35.0,
      });

      if (!rpcError && rpcResult && (rpcResult as any).success && (rpcResult as any).order_id) {
        show('تم العثور على فني وتثبيت الطلب بنجاح!', 'success');
        router.replace(`/order/${(rpcResult as any).order_id}` as any);
        return;
      }

      const rpcMsg = ((rpcResult as any)?.message || rpcError?.message || '') as string;
      if (rpcMsg.includes('طلب نشط') || rpcMsg.includes('لا يتوفر فني')) {
        setSubmitting(false);
        setSearchStatusText('اطلب الآن');
        if (rpcMsg.includes('طلب نشط')) {
          show(rpcMsg, 'error');
          const { data: activeOrders } = await supabase
            .from('orders')
            .select('id')
            .eq('customer_id', profile.id)
            .not('status', 'in', '("completed","cancelled")')
            .limit(1);
          if (activeOrders?.[0]?.id) router.replace(`/order/${activeOrders[0].id}` as any);
        } else {
          Alert.alert('اعتذار', 'لا يتوفر فني بالقرب منك حالياً، نأسف، يرجى المحاولة لاحقاً.');
        }
        return;
      }

      // مسار احتياطي إن لم تُنشر create_order بعد
      setSearchStatusText('جارٍ التحقق من الطلبات النشطة...');
      const { data: activeOrders, error: activeErr } = await supabase
        .from('orders')
        .select('id, status')
        .eq('customer_id', profile.id)
        .not('status', 'in', '("completed","cancelled")');
      if (activeErr) throw activeErr;
      if (activeOrders && activeOrders.length > 0) {
        show('لديك طلب نشط بالفعل، سيتم توجيهك إليه', 'error');
        router.replace(`/order/${activeOrders[0].id}` as any);
        return;
      }

      setSearchStatusText('جارٍ البحث عن أقرب فني مؤهل...');
      const { data: nearestTech, error: techErr } = await supabase.rpc('find_nearest_technician', {
        p_service_id: service.id,
        p_customer_lat: customerLat,
        p_customer_lng: customerLng,
        p_max_distance_km: 35.0,
      });
      if (techErr) console.warn('RPC warning:', techErr.message);

      let assignedTechId = null as string | null;
      if (nearestTech && Array.isArray(nearestTech) && nearestTech.length > 0) {
        assignedTechId = nearestTech[0].technician_id;
      }
      if (!assignedTechId) {
        setSubmitting(false);
        setSearchStatusText('اطلب الآن');
        Alert.alert('اعتذار', 'لا يتوفر فني بالقرب منك حالياً، نأسف، يرجى المحاولة لاحقاً.');
        return;
      }

      setSearchStatusText('جاري إنشاء وتثبيت الطلب...');
      const { data: newOrder, error: orderErr } = await supabase
        .from('orders')
        .insert({
          customer_id: profile.id,
          service_id: service.id,
          technician_id: assignedTechId,
          status: 'accepted',
          accepted_at: new Date().toISOString(),
          location_lat: customerLat,
          location_lng: customerLng,
          location_address: orderAddress,
          description: orderDescription,
        })
        .select('id')
        .single();
      if (orderErr) throw orderErr;
      if (!newOrder) throw new Error('فشل إنشاء الطلب');
      try {
        await supabase.from('profiles').update({ technician_status: 'busy' }).eq('id', assignedTechId);
      } catch (_) {}

      show('تم العثور على فني وتثبيت الطلب بنجاح!', 'success');
      router.replace(`/order/${newOrder.id}` as any);
    } catch (err: any) {
      show(err.message || 'حدث خطأ أثناء معالجة الطلب', 'error');
      setSubmitting(false);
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