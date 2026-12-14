import { useState, useEffect, useCallback } from 'react';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import {
  View, Text, StyleSheet, ScrollView, RefreshControl, TextInput,
  Modal, ActivityIndicator, Image,
} from 'react-native';
import { AppButton } from '@/components/AppButton';
import { Search, Star, ChevronLeft, Sparkles, ShieldCheck, BrainCircuit, Tag, Camera, X } from 'lucide-react-native';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { ThemeToggle } from '@/components/ThemeToggle';
import NotificationBell from '@/components/NotificationBell';
import { ServiceCardSkeleton } from '@/components/ShimmerBox';
import { EmptyState } from '@/components/EmptyState';
import { UserAvatar } from '@/components/UserAvatar';
import { AdBannerCarousel, AdBanner } from '@/components/AdBannerCarousel';
import { OfflineBanner } from '@/components/OfflineBanner';
import { reportNativeScroll } from '@/lib/tab-bar-scroll';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWindowDimensions } from 'react-native';
import { supabase } from '@/lib/supabase';
import { cacheGet, cacheSet, CacheTTL } from '@/lib/cache';
import { getServiceIcon } from '@/components/ServiceIcon';
import { calculateDistance } from '@/lib/format';
import { CURRENCY, SERVICE_CATEGORIES, PROMO_CUSTOMER_DISCOUNT, BRAND_NAME, BRAND_LOGO, ORDER_STATUS_LABELS, ORDER_STATUS_COLORS } from '@/lib/constants';
import type { Service, Profile, Offer, Order } from '@/types/database';

type DiagnosisResult = {
  specialty: string;
  serviceId?: string;
  serviceName?: string;
  confidence: number;
  summary: string;
};

export default function CustomerHome() {
  const { profile } = useAuth();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isTablet = width >= 600;
  const [services, setServices] = useState<Service[]>([]);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [topTechnicians, setTopTechnicians] = useState<Profile[]>([]);
  const [diagnosisModal, setDiagnosisModal] = useState(false);
  const [diagnosisText, setDiagnosisText] = useState('');
  const [diagnosing, setDiagnosing] = useState(false);
  const [diagnosisResult, setDiagnosisResult] = useState<DiagnosisResult | null>(null);
  const [diagnosisImageUri, setDiagnosisImageUri] = useState<string | null>(null);
  const [diagnosisImageBase64, setDiagnosisImageBase64] = useState<string | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [banners, setBanners] = useState<AdBanner[]>([]);

  const loadData = useCallback(async () => {
    try {
      setLoadError(null);
      const cachedServices = await cacheGet<Service[]>('services', CacheTTL.services);
      if (cachedServices?.length) setServices(cachedServices);

      const { data: servicesData } = await supabase.from('services').select('*').eq('active', true).order('category');
      const list = (servicesData as Service[]) || [];
      setServices(list);
      if (list.length) await cacheSet('services', list);

      // جلب العروض النشطة مع قواعدها وصورها المضافة من الأدمن
      const { data: offerData } = await supabase
        .from('offers')
        .select('*')
        .eq('active', true)
        .eq('target_type', 'customers')
        .lte('starts_at', new Date().toISOString())
        .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`)
        .order('created_at', { ascending: false });
      setOffers((offerData as Offer[]) || []);

      const { data: bannerData } = await supabase
        .from('ad_banners')
        .select('id, title, image_url, target_category, target_path')
        .eq('active', true)
        .order('sort_order')
        .order('created_at', { ascending: false });
      setBanners((bannerData as AdBanner[]) || []);

      const { data: techs } = await supabase
        .from('technician_public_profiles')
        .select('*')
        .eq('technician_status', 'available')
        .limit(10);
      
      const technicians = (techs as Profile[]) || [];
      if (technicians.length > 0) {
        const { data: reviews } = await supabase
          .from('reviews')
          .select('reviewed_id, rating')
          .in('reviewed_id', technicians.map((tech) => tech.id));

        const ratings = new Map<string, number[]>();
        (reviews || []).forEach((review) => {
          const values = ratings.get(review.reviewed_id) || [];
          values.push(Number(review.rating));
          ratings.set(review.reviewed_id, values);
        });

        setTopTechnicians(
          technicians.map((tech) => {
            const values = ratings.get(tech.id) || [];
            return {
              ...tech,
              average_rating: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0,
              review_count: values.length,
            };
          })
        );
      } else {
        setTopTechnicians([]);
      }
      if (profile?.id) {
        const { data: active } = await supabase
          .from('orders')
          .select('id, status, created_at, service:services(name)')
          .eq('customer_id', profile.id)
          .not('status', 'in', '("completed","cancelled")')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        setActiveOrder((active as any) || null);
      } else {
        setActiveOrder(null);
      }
    } catch (err: any) {
      console.error('Error loading home data:', err);
      setLoadError(err?.message || 'تعذر تحميل البيانات');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profile?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredServices = services.filter((s) => {
    const matchesSearch = !search || s.name.includes(search) || s.description?.includes(search);
    const matchesCategory = !selectedCategory || s.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });
  const visibleOffers = offers.filter((offer) => (
    !selectedCategory || !offer.service_categories?.length || offer.service_categories.includes(selectedCategory)
  ));

  const handleOrderService = (service: Service) => {
    router.push({ pathname: '/create-request', params: { serviceId: service.id } } as any);
  };

  const runDiagnosis = async () => {
    if (!diagnosisText.trim() && !diagnosisImageBase64) return;
    setDiagnosing(true);
    setDiagnosisResult(null);
    try {
      const { data, error } = await supabase.functions.invoke('gemini-diagnose', {
        body: { description: diagnosisText.trim(), imageBase64: diagnosisImageBase64 || undefined },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setDiagnosisResult(data as DiagnosisResult);
    } catch (err: any) {
      setDiagnosisResult({ specialty: 'أجهزة', confidence: 0, summary: err.message || 'فشل التشخيص' });
    } finally {
      setDiagnosing(false);
    }
  };

  const pickDiagnosisImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.65,
      base64: true,
    });
    if (!result.canceled && result.assets[0]) {
      setDiagnosisImageUri(result.assets[0].uri);
      setDiagnosisImageBase64(result.assets[0].base64 || null);
    }
  };

  const createOrderFromDiagnosis = async () => {
    if (!diagnosisResult || !profile) return;
    try {
      let serviceId = diagnosisResult.serviceId;

      if (!serviceId) {
        const { data: service } = await supabase
          .from('services')
          .select('id')
          .eq('category', diagnosisResult.specialty)
          .eq('active', true)
          .limit(1)
          .maybeSingle();

        serviceId = service?.id;
      }

      if (!serviceId) {
        const { data: fallback } = await supabase.from('services').select('id').eq('active', true).limit(1).maybeSingle();
        serviceId = fallback?.id;
      }

      if (!serviceId) return;

      setDiagnosisModal(false);
      setDiagnosisText('');
      setDiagnosisResult(null);

      // التوجيه الصحيح لصفحة إنشاء الطلب وتمرير الـ ID ووصف العطل بدقة
      router.push({
        pathname: '/create-request',
        params: {
          serviceId: serviceId,
          initialDescription: `${diagnosisResult.summary} (تشخيص الذكاء الاصطناعي: ${diagnosisResult.specialty}${diagnosisResult.serviceName ? ` - ${diagnosisResult.serviceName}` : ''})`,
        },
      } as any);
    } catch (err) {
      console.error('Diagnosis routing error:', err);
      setDiagnosisModal(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <OfflineBanner />
      {/* Header */}
        <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border, paddingTop: insets.top + 10 }]}>
        <View style={styles.headerTop}>
          <View style={styles.headerRight}>
            <ThemeToggle compact />
            <NotificationBell />
            <View style={[styles.brandBadge, { backgroundColor: colors.primaryLight }]}>
              <Star color={colors.primary} size={16} fill={colors.primary} />
              <Text style={[styles.brandText, { color: colors.primary }]}>
                {BRAND_NAME} {BRAND_LOGO}
              </Text>
            </View>
          </View>
          <View style={styles.headerUserBlock}>
            <UserAvatar name={profile?.full_name} size={40} />
            <View style={[styles.headerUserText, { flex: 1 }]}>
              <Text style={[styles.greeting, { color: colors.subtext }]}>مرحباً،</Text>
              <Text style={[styles.userName, { color: colors.text }]} numberOfLines={1}>
                {profile?.full_name || 'زبون'}
              </Text>
            </View>
          </View>
        </View>

        <View style={[styles.searchBox, { backgroundColor: colors.inputBg }]}>
          <Search color={colors.subtext} size={20} style={{ marginHorizontal: 10 }} />
          <TextInput
                underlineColorAndroid="transparent"
            style={[styles.searchInput, { color: colors.text }]}
            placeholder="ابحث عن خدمة..."
            placeholderTextColor={colors.subtext}
            value={search}
            onChangeText={setSearch}
            textAlign="right"
          />
        </View>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        scrollEventThrottle={16}
        onScroll={(e) => reportNativeScroll(e.nativeEvent.contentOffset.y)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} colors={[colors.primary]} />}
      >
        <AdBannerCarousel banners={banners} onPress={(banner) => {
          if (banner.target_category) setSelectedCategory(banner.target_category);
          else if (banner.target_path) router.push(banner.target_path as any);
        }} />

        {banners.length > 0 && <View style={{ height: 2 }} />}

        {/* Active Offers & Banners (عروض والبانرات المتحركة والصورية من الأدمن) */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 0 }]}>العروض</Text>
          <AppButton onPress={() => router.push('/offers' as any)}>
            <Text style={[styles.viewOffersText, { color: colors.primary }]}>عرض الكل <ChevronLeft color={colors.primary} size={18} /></Text>
          </AppButton>
        </View>
        {visibleOffers.map((offer) => (
          <View key={offer.id} style={[styles.offerBannerCard, { backgroundColor: colors.cardBg, borderColor: colors.accent }]}>
            {offer.image_url ? <Image source={{ uri: offer.image_url }} style={styles.offerBannerImage} resizeMode="cover" /> : null}
            <View style={styles.offerBannerContent}>
              <View style={styles.offerBannerTopRow}>
                <Tag color={colors.accent} size={18} />
                <Text style={styles.offerBannerTitle}>{offer.title}</Text>
              </View>
              <Text style={[styles.promoDesc, { color: colors.subtext }]}>{offer.customer_description || offer.description}</Text>
            </View>
          </View>
        ))}

        {/* First Order Discount Promo */}
        {!profile?.promo_discount_used && (
          <View style={[styles.promoBanner, { backgroundColor: colors.promoBg, borderColor: colors.promoBorder }]}>
            <Sparkles color={colors.accent} size={22} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.promoTitle, { color: colors.promoTitle }]}>خصم أول طلب</Text>
              <Text style={[styles.promoDesc, { color: colors.promoText }]}>
                احصل على خصم {PROMO_CUSTOMER_DISCOUNT} {CURRENCY} على أول صيانة
              </Text>
            </View>
          </View>
        )}



{/* شريط الطلب النشط */}
        {activeOrder && (
          <AppButton
            style={[styles.activeOrderBanner, { backgroundColor: (ORDER_STATUS_COLORS[activeOrder.status] || colors.primary) + '22', borderColor: ORDER_STATUS_COLORS[activeOrder.status] || colors.primary }]}
            onPress={() => router.push(`/order/${activeOrder.id}` as any)}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.activeOrderTitle, { color: colors.text }]}>طلب نشط — تابع حالته</Text>
              <Text style={[styles.activeOrderSub, { color: colors.subtext }]}>
                {ORDER_STATUS_LABELS[activeOrder.status] || activeOrder.status}
                {(activeOrder as any).service?.name ? ` · ${(activeOrder as any).service.name}` : ''}
              </Text>
            </View>
            <ChevronLeft color={colors.primary} size={20} />
          </AppButton>
        )}

        {/* AI Diagnosis Button */}
        <AppButton
          variant="primary"
          style={[styles.aiDiagnosisBtn]}
          onPress={() => setDiagnosisModal(true)}
          activeOpacity={0.88}
        >
          <BrainCircuit color="#fff" size={28} />
          <View style={{ flex: 1 }}>
            <Text style={styles.aiDiagnosisTitle}>تشخيص العطل بالذكاء الاصطناعي</Text>
            <Text style={styles.aiDiagnosisDesc}>صوّر العطل أو اصفه وسيحدد التطبيق التخصص المطلوب</Text>
          </View>
          <ChevronLeft color="#fff" size={20} />
        </AppButton>

        {loadError ? (
          <EmptyState
            icon="⚠️"
            title="تعذر تحميل البيانات"
            description={loadError}
            actionLabel="إعادة المحاولة"
            onAction={() => { setRefreshing(true); loadData(); }}
          />
        ) : null}

        {/* Categories Horizontal Scroll */}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>الأقسام</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoriesScroll}>
          <AppButton
            style={[
              styles.categoryChip,
              { backgroundColor: colors.chipBg, borderColor: colors.border },
              !selectedCategory && { backgroundColor: colors.primary, borderColor: colors.primary },
            ]}
            onPress={() => setSelectedCategory(null)}
          >
            <Text style={[styles.categoryText, { color: colors.chipText }, !selectedCategory && { color: colors.chipActiveText }]}>
              الكل
            </Text>
          </AppButton>
          {SERVICE_CATEGORIES.map((cat) => {
            const Icon = getServiceIcon(cat.icon);
            const active = selectedCategory === cat.id;
            return (
              <AppButton
                key={cat.id}
                style={[
                  styles.categoryChip,
                  { backgroundColor: colors.chipBg, borderColor: colors.border },
                  active && { backgroundColor: colors.primary, borderColor: colors.primary },
                ]}
                onPress={() => setSelectedCategory(cat.id)}
              >
                <Icon color={active ? '#fff' : cat.color} size={22} />
                <Text style={[styles.categoryText, { color: colors.chipText }, active && { color: colors.chipActiveText }]}>
                  {cat.name}
                </Text>
              </AppButton>
            );
          })}
        </ScrollView>

        {/* Available Services Grid */}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>الخدمات المتاحة</Text>
        {loading ? (
          <View style={styles.servicesGrid}>
            {[1, 2, 3, 4].map((i) => (
              <ServiceCardSkeleton key={i} />
            ))}
          </View>
        ) : filteredServices.length === 0 ? (
          <EmptyState
            icon="🔧"
            title="لا توجد خدمات حالياً"
            description="جرّب تصنيفاً آخر أو اسحب للتحديث"
            actionLabel="تحديث"
            onAction={() => { setRefreshing(true); loadData(); }}
          />
        ) : (
          <View style={styles.servicesGrid}>
            {filteredServices.map((service) => {
              const Icon = getServiceIcon(service.icon);
              return (
                <AppButton
                  key={service.id}
                  style={[styles.serviceCard, { width: isTablet ? '31.5%' : '48%', backgroundColor: colors.cardBg, borderColor: colors.border }]}
                  onPress={() => handleOrderService(service)}
                  activeOpacity={0.85}
                >
                  <View style={[styles.serviceIconBox, { backgroundColor: colors.iconBg }]}>
                    <Icon color={colors.primary} size={24} />
                  </View>
                  <Text style={[styles.serviceName, { color: colors.text }]} numberOfLines={2}>
                    {service.name}
                  </Text>
                  <Text style={[styles.servicePrice, { color: colors.subtext }]}>يُحدد بعد معاينة الفني</Text>

                  <View style={[styles.warrantyBadge, { backgroundColor: colors.success + '15' }]}>
                    <ShieldCheck color={colors.success} size={18} />
                    <Text style={[styles.warrantyText, { color: colors.success }]}>ضمان 3 أيام</Text>
                  </View>

                  <View style={[styles.orderBtn, { backgroundColor: colors.iconBg }]}>
                    <Text style={[styles.orderBtnText, { color: colors.primary }]}>اطلب الآن</Text>
                    <ChevronLeft color={colors.primary} size={22} />
                  </View>
                </AppButton>
              );
            })}
          </View>
        )}

        {/* Top Technicians Section */}
        {topTechnicians.length > 0 && (
          <>
            <View style={[styles.sectionHeaderRow, { marginTop: 12 }]}>
              <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 0 }]}>فنيون متاحون بالقرب منك</Text>
              <AppButton onPress={() => router.push('/technicians' as any)}>
                <Text style={[styles.viewOffersText, { color: colors.primary }]}>مقارنة الفنيين</Text>
              </AppButton>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.techsScroll}>
              {topTechnicians.map((tech) => {
                const dist =
                  profile?.location_lat && tech.location_lat
                    ? calculateDistance(profile.location_lat, profile.location_lng!, tech.location_lat, tech.location_lng!)
                    : null;
                return (
                  <View key={tech.id} style={[styles.techCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
                    <View style={[styles.techAvatar, { backgroundColor: colors.iconBg }]}>
                      <Text style={[styles.techInitial, { color: colors.primary }]}>{tech.full_name?.charAt(0) || 'ف'}</Text>
                    </View>
                    <Text style={[styles.techName, { color: colors.text }]} numberOfLines={1}>
                      {tech.full_name}
                    </Text>
                    <Text style={[styles.techSpecialty, { color: colors.subtext }]} numberOfLines={1}>
                      {tech.specialty || 'فني صيانة'}
                    </Text>
                    <View style={styles.techInfo}>
                      <Star color={colors.accent} size={18} fill={colors.accent} />
                      <Text style={[styles.techRating, { color: colors.accent }]}>
                        {tech.review_count ? `${tech.average_rating?.toFixed(1)} (${tech.review_count})` : 'جديد'}
                      </Text>
                    </View>
                    {dist !== null && <Text style={[styles.techDist, { color: colors.subtext }]}>{dist} كم</Text>}
                  </View>
                );
              })}
            </ScrollView>
          </>
        )}
      </ScrollView>

      {/* AI Diagnosis Modal */}
      <Modal visible={diagnosisModal} animationType="slide" transparent onRequestClose={() => setDiagnosisModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.cardBg }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>تشخيص العطل بالذكاء الاصطناعي</Text>
              <Text style={{ fontFamily: 'Cairo-Regular', fontSize: 12, color: colors.subtext, textAlign: 'right', marginBottom: 8 }}>
                للاستشارة فقط وغير ملزم — السعر النهائي يحدده الفني بعد المعاينة.
              </Text>
              <AppButton
                onPress={() => {
                  setDiagnosisModal(false);
                  setDiagnosisResult(null);
                  setDiagnosisImageUri(null);
                  setDiagnosisImageBase64(null);
                }}
              >
                <Text style={[styles.modalClose, { color: colors.subtext }]}>إغلاق</Text>
              </AppButton>
            </View>

            <Text style={[styles.modalLabel, { color: colors.text }]}>اكتب وصف المشكلة أو العطل:</Text>
            <TextInput
                underlineColorAndroid="transparent"
              style={[styles.diagnosisInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]}
              value={diagnosisText}
              onChangeText={setDiagnosisText}
              placeholder="مثال: المكيف لا يبرد والهواء الخارج منه دافئ ويصدر صوتاً عريضاً..."
              placeholderTextColor={colors.subtext}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
              textAlign="right"
            />

            <AppButton style={[styles.imagePickerBtn, { borderColor: colors.border, backgroundColor: colors.inputBg }]} onPress={pickDiagnosisImage}>
              {diagnosisImageUri ? <Image source={{ uri: diagnosisImageUri }} style={styles.diagnosisImagePreview} /> : <Camera color={colors.primary} size={20} />}
              <Text style={[styles.imagePickerText, { color: colors.text }]}>{diagnosisImageUri ? 'تم إرفاق صورة العطل' : 'إرفاق صورة للعطل'}</Text>
              {diagnosisImageUri && <X color={colors.subtext} size={18} onPress={() => { setDiagnosisImageUri(null); setDiagnosisImageBase64(null); }} />}
            </AppButton>

            <AppButton
              variant="primary"
              style={[styles.diagnoseBtn, (diagnosing || (!diagnosisText.trim() && !diagnosisImageBase64)) && styles.submitBtnDisabled]}
              onPress={runDiagnosis}
              disabled={diagnosing || (!diagnosisText.trim() && !diagnosisImageBase64)}
            >
              {diagnosing ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <BrainCircuit color="#fff" size={18} />
                  <Text style={styles.diagnoseBtnText}>بدء التشخيص الآن</Text>
                </>
              )}
            </AppButton>

            {diagnosisResult && (
              <View style={[styles.resultBox, { backgroundColor: colors.inputBg, borderColor: colors.primary }]}>
                <View style={styles.resultHeader}>
                  <ShieldCheck color={colors.success} size={20} />
                  <Text style={[styles.resultSpecialty, { color: colors.text }]}>
                    التخصص: {diagnosisResult.specialty} {diagnosisResult.serviceName ? `(${diagnosisResult.serviceName})` : ''}
                  </Text>
                  {diagnosisResult.confidence > 0 && (
                    <Text style={[styles.resultConfidence, { color: colors.subtext }]}>
                      دقة {Math.round(diagnosisResult.confidence * 100)}%
                    </Text>
                  )}
                </View>
                <Text style={[styles.resultSummary, { color: colors.subtext }]}>{diagnosisResult.summary}</Text>
                <AppButton style={[styles.createOrderBtn, { backgroundColor: colors.success }]} onPress={createOrderFromDiagnosis}>
                  <Text style={styles.createOrderBtnText}>إنشاء الطلب وتوجيهه للفنيين</Text>
                </AppButton>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingTop: 10, paddingBottom: 16, paddingHorizontal: 16, borderBottomWidth: 1 },
  headerTop: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  headerUserBlock: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  headerUserText: { alignItems: 'flex-end', flexShrink: 1, minWidth: 0 },
  headerRight: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, flexShrink: 0 },
  brandBadge: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6 },
  brandText: { fontFamily: 'Cairo-Bold', fontSize: 12 },
  greeting: { fontFamily: 'Cairo-Regular', fontSize: 13 },
  userName: { fontFamily: 'Cairo-Bold', fontSize: 16 },
  searchBox: { flexDirection: 'row-reverse', alignItems: 'center', borderRadius: 12, paddingVertical: 6, paddingHorizontal: 6 },
  searchInput: { flex: 1, fontFamily: 'Cairo-Regular', fontSize: 14, paddingVertical: 6 },
  scrollView: { flex: 1 },
  body: { padding: 16, paddingBottom: 24 },
  promoBanner: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, borderRadius: 16, padding: 14, marginBottom: 16, borderWidth: 1 },
  activeOrderBanner: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 14 },
  activeOrderTitle: { fontFamily: 'Cairo-Bold', fontSize: 14, textAlign: 'right' },
  activeOrderSub: { fontFamily: 'Cairo-Regular', fontSize: 12, textAlign: 'right', marginTop: 2 },
  offerBannerCard: { borderRadius: 16, marginBottom: 14, borderWidth: 1, overflow: 'hidden' },
  offerBannerImage: { width: '100%', height: 140 },
  offerBannerContent: { padding: 14 },
  offerBannerTopRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginBottom: 4 },
  offerBannerTitle: { fontFamily: 'Cairo-Bold', fontSize: 15, color: '#fff', textAlign: 'right' },
  promoTitle: { fontFamily: 'Cairo-Bold', fontSize: 14, textAlign: 'right' },
  promoDesc: { fontFamily: 'Cairo-Regular', fontSize: 12, marginTop: 2, textAlign: 'right' },
  aiDiagnosisBtn: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, borderRadius: 16, padding: 16, marginBottom: 20 },
  aiDiagnosisTitle: { fontFamily: 'Cairo-Bold', fontSize: 15, color: '#fff', textAlign: 'right' },
  aiDiagnosisDesc: { fontFamily: 'Cairo-Regular', fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 2, textAlign: 'right' },
  sectionTitle: { fontFamily: 'Cairo-SemiBold', fontSize: 17, marginBottom: 12, textAlign: 'right' },
  sectionHeaderRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  viewOffersText: { fontFamily: 'Cairo-Medium', fontSize: 12 },
  categoriesScroll: { marginBottom: 20, marginHorizontal: -16, paddingHorizontal: 16 },
  categoryChip: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, marginLeft: 8 },
  categoryText: { fontFamily: 'Cairo-Medium', fontSize: 13 },
  servicesGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 16 },
  serviceCard: { flexDirection: 'column', borderRadius: 16, padding: 14, borderWidth: 1, marginBottom: 12, minHeight: 160, alignItems: 'stretch' },
  serviceIconBox: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginBottom: 10, alignSelf: 'flex-end' },
  serviceName: { fontFamily: 'Cairo-Bold', fontSize: 15, textAlign: 'right', marginTop: 10, marginBottom: 4 },
  servicePrice: { fontFamily: 'Cairo-Regular', fontSize: 12, marginBottom: 8, textAlign: 'right' },
  warrantyBadge: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, marginBottom: 10, alignSelf: 'flex-end' },
  warrantyText: { fontFamily: 'Cairo-Medium', fontSize: 11 },
  orderBtn: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  orderBtnText: { fontFamily: 'Cairo-Medium', fontSize: 12 },
  emptyText: { fontFamily: 'Cairo-Regular', fontSize: 14, textAlign: 'center', marginVertical: 30 },
  techsScroll: { marginBottom: 10 },
  techCard: { width: 135, borderRadius: 18, padding: 12, marginLeft: 12, alignItems: 'center', borderWidth: 1 },
  techAvatar: { width: 46, height: 46, borderRadius: 23, justifyContent: 'center', alignItems: 'center', marginBottom: 6 },
  techInitial: { fontFamily: 'Cairo-Bold', fontSize: 18 },
  techName: { fontFamily: 'Cairo-SemiBold', fontSize: 13, marginBottom: 2, textAlign: 'center' },
  techSpecialty: { fontFamily: 'Cairo-Regular', fontSize: 11, marginBottom: 6, textAlign: 'center' },
  techInfo: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  techRating: { fontFamily: 'Cairo-Medium', fontSize: 12 },
  techDist: { fontFamily: 'Cairo-Regular', fontSize: 11, marginTop: 4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 36, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { fontFamily: 'Cairo-Bold', fontSize: 18 },
  modalClose: { fontFamily: 'Cairo-Medium', fontSize: 14 },
  modalLabel: { fontFamily: 'Cairo-Medium', fontSize: 14, marginBottom: 8, textAlign: 'right' },
  diagnosisInput: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontFamily: 'Cairo-Regular', fontSize: 14, borderWidth: 1, minHeight: 90, marginBottom: 14 },
  imagePickerBtn: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderRadius: 12, borderWidth: 1, padding: 10, marginBottom: 14 },
  diagnosisImagePreview: { width: 38, height: 38, borderRadius: 8 },
  imagePickerText: { flex: 1, fontFamily: 'Cairo-Medium', fontSize: 13, textAlign: 'right' },
  diagnoseBtn: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, paddingVertical: 12 },
  submitBtnDisabled: { opacity: 0.6 },
  diagnoseBtnText: { fontFamily: 'Cairo-Bold', fontSize: 14, color: '#fff' },
  resultBox: { borderRadius: 14, padding: 14, marginTop: 14, borderWidth: 1 },
  resultHeader: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginBottom: 8 },
  resultSpecialty: { flex: 1, fontFamily: 'Cairo-Bold', fontSize: 14, textAlign: 'right' },
  resultConfidence: { fontFamily: 'Cairo-Regular', fontSize: 11 },
  resultSummary: { fontFamily: 'Cairo-Regular', fontSize: 13, lineHeight: 20, marginBottom: 12, textAlign: 'right' },
  createOrderBtn: { borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  createOrderBtnText: { fontFamily: 'Cairo-Bold', fontSize: 13, color: '#fff' },
});
