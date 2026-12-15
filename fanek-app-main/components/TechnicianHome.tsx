import { useState, useEffect, useCallback } from 'react';
import { router } from 'expo-router';
import {
  View, Text, StyleSheet, ScrollView, RefreshControl, Alert, Image, Platform, Linking,
} from 'react-native';
import {
  MapPin, Star, ChevronLeft, Clock, AlertCircle, CheckCircle, Wrench, ShieldCheck, Tag,
} from 'lucide-react-native';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { ThemeToggle } from '@/components/ThemeToggle';
import NotificationBell from '@/components/NotificationBell';
import { AppButton } from '@/components/AppButton';
import { supabase } from '@/lib/supabase';
import { getServiceIcon } from '@/components/ServiceIcon';
import { formatCurrency, calculateDistance, timeAgo } from '@/lib/format';
import { ORDER_STATUS_LABELS, ORDER_STATUS_COLORS, BRAND_NAME, BRAND_LOGO } from '@/lib/constants';
import type { Order, Wallet, Offer } from '@/types/database';
import { reportNativeScroll } from '@/lib/tab-bar-scroll';

export default function TechnicianHome() {
  const { profile, refreshProfile } = useAuth();
  const { colors } = useTheme();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [availableOrders, setAvailableOrders] = useState<Order[]>([]);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [acceptingOrderId, setAcceptingOrderId] = useState<string | null>(null);
  const [agentCode, setAgentCode] = useState<string | null>(null);
  const [codeLoading, setCodeLoading] = useState(false);


  const effectiveBalance = wallet?.balance ?? 0;
  const isBlocked = effectiveBalance <= 0;

  const loadData = useCallback(async () => {
    if (!profile) return;
    try {
      const { data: walletData, error: walletError } = await supabase
        .from('wallets')
        .select('*')
        .eq('technician_id', profile.id)
        .maybeSingle();
      if (walletError) throw walletError;
      setWallet(walletData as Wallet | null);

      const { data: offerData, error: offerError } = await supabase
        .from('offers')
        .select('*')
        .eq('active', true)
        .eq('target_type', 'technicians')
        .lte('starts_at', new Date().toISOString())
        .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`)
        .order('created_at', { ascending: false })
        .limit(3);
      if (offerError) throw offerError;
      setOffers((offerData as Offer[]) || []);

      const { data: active, error: activeError } = await supabase
        .from('orders')
        .select(`*, service:services(*), customer:profiles!orders_customer_id_fkey(*)`)
        .eq('technician_id', profile.id)
        .in('status', ['accepted', 'en_route', 'arrived', 'in_progress', 'work_done', 'invoice_issued', 'awaiting_payment'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (activeError) throw activeError;
      setActiveOrder(active as Order | null);

      const currentBalance = Number(walletData?.balance ?? 0);
      const canReceive =
        profile.technician_status === 'available' ||
        Boolean((profile as any).technician_enabled);

      if (canReceive) {
        // طلبات جديدة غير معيّنة — تظهر في الرئيسية حتى يقبلها الفني
        const { data: newOrders, error: ordersError } = await supabase
          .from('orders')
          .select(`*, service:services(*), customer:profiles!orders_customer_id_fkey(*)`)
          .eq('status', 'new')
          .is('technician_id', null)
          .order('created_at', { ascending: false })
          .limit(30);
        if (ordersError) {
          console.warn('available orders', ordersError);
          setAvailableOrders([]);
        } else {
          setAvailableOrders((newOrders as Order[]) || []);
        }
      } else {
        setAvailableOrders([]);
      }
    } catch {
      Alert.alert('تعذر تحميل البيانات', 'تحقق من اتصالك بالإنترنت ثم حاول التحديث مرة أخرى.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profile]);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    if (!profile?.id) return;
    const channel = supabase
      .channel(`technician-home-${profile.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, () => { void loadData(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, () => { void loadData(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${profile.id}` }, async () => {
        await refreshProfile();
        await loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => { loadData(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [profile?.id, refreshProfile, loadData]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadData();
  };

  const notify = (title: string, message: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.alert(`${title}\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const handleToggleStatus = async () => {
    if (!profile?.id || statusUpdating) return;

    // اعتماد الحساب أولاً
    if ((profile as any).verification_status && (profile as any).verification_status !== 'approved') {
      notify('الحساب غير مفعّل', 'يجب اعتماد حسابك من الإدارة قبل تفعيل استقبال الطلبات.');
      return;
    }
    if ((profile as any).account_status && (profile as any).account_status !== 'active') {
      notify('الحساب غير نشط', 'حسابك غير نشط حالياً. تواصل مع الدعم.');
      return;
    }

    const enabled = profile.technician_status === 'available';
    const newEnabled = !enabled;

    // حدّث المحفظة قبل الحكم على الرصيد
    let balance = wallet?.balance ?? 0;
    try {
      const { data: walletRow } = await supabase
        .from('wallets')
        .select('balance')
        .eq('technician_id', profile.id)
        .maybeSingle();
      if (walletRow?.balance != null) {
        balance = Number(walletRow.balance);
        setWallet((prev) => (prev ? { ...prev, balance } : prev));
      }
    } catch {
      // نكمل بالمتوفّر محلياً
    }

    if (newEnabled && balance <= 0) {
      notify('الرصيد غير كافٍ', 'اشحن محفظتك أولاً حتى تتمكن من استقبال الطلبات.');
      return;
    }

    setStatusUpdating(true);
    try {
      const nextStatus = newEnabled ? 'available' : 'offline';

      // المسار الأساسي المتوافق مع قاعدة البيانات الحالية:
      // نحدّث technician_status فقط — بدون أي إشارة لعمود technician_enabled
      const { error: statusErr } = await supabase
        .from('profiles')
        .update({ technician_status: nextStatus })
        .eq('id', profile.id);

      if (statusErr) throw statusErr;

      // مسار اختياري: RPC إن وُجدت (نتجاهل أخطاء العمود/الدالة المفقودة)
      try {
        const { data, error: rpcErr } = await supabase.rpc('set_technician_availability', {
          p_enabled: newEnabled,
        });
        if (!rpcErr && data && typeof data === 'object' && (data as any).success === false) {
          // رجّع الحالة كما كانت لو السيرفر رفض منطقياً (رصيد/اعتماد)
          await supabase
            .from('profiles')
            .update({ technician_status: enabled ? 'available' : 'offline' })
            .eq('id', profile.id);
          throw new Error((data as any).message || 'تعذر تحديث الحالة');
        }
      } catch (rpcCatch: any) {
        const msg = String(rpcCatch?.message || '');
        if (msg && !msg.includes('technician_enabled') && !msg.includes('schema cache') && !msg.includes('function') && !msg.includes('PGRST')) {
          // فقط أخطاء منطق العمل تُعرض؛ أخطاء المخطط تُتجاهل لأن التحديث الأساسي نجح
          if (msg.includes('الرصيد') || msg.includes('اعتماد') || msg.includes('نشط') || msg.includes('مصرح')) {
            throw rpcCatch;
          }
        }
      }

      await refreshProfile();
      await loadData();
      notify(
        'تم تحديث الحالة',
        newEnabled ? 'أنت الآن متصل ويمكنك استقبال الطلبات.' : 'تم إيقاف استقبال الطلبات.',
      );
    } catch (e: any) {
      const msg = String(e?.message || '');
      // لا نعرض أخطاء مخطط technician_enabled للمستخدم
      if (msg.includes('technician_enabled') || msg.includes('schema cache')) {
        await refreshProfile();
        await loadData();
        notify(
          'تم تحديث الحالة',
          newEnabled ? 'أنت الآن متصل ويمكنك استقبال الطلبات.' : 'تم إيقاف استقبال الطلبات.',
        );
      } else {
        notify('تعذر تحديث الحالة', msg || 'لم نتمكن من تغيير حالة الاتصال. حاول مرة أخرى.');
      }
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleAcceptOrder = async (order: Order) => {
    if (!profile) return;

    if (isBlocked) {
      Alert.alert('تنبيه', 'رصيدك الحالي غير كافٍ لقبول الطلبات. يرجى شحن المحفظة أولاً.');
      return;
    }

    setAcceptingOrderId(order.id);
    try {
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('accept_order', { p_order_id: order.id });
      let accepted = null as { id: string } | null;
      let error = rpcErr;
      if (!rpcErr && rpcRes && (rpcRes as any).success) {
        accepted = { id: order.id };
        error = null;
      }

      if (error) throw error;
      if (!accepted) {
        Alert.alert('تعذر قبول الطلب', 'قد يكون فني آخر قد قبله للتو. حدّث القائمة للتحقق.');
        await loadData();
        return;
      }

      await refreshProfile();
      await loadData();
      // حدّث القائمة محلياً ثم افتح التفاصيل بعد لحظة
      setAvailableOrders((prev) => prev.filter((o) => o.id !== order.id));
      setActiveOrder(order);
      setTimeout(() => {
        try {
          router.push({ pathname: '/order/[id]', params: { id: String(order.id) } } as any);
        } catch {
          router.replace(`/order/${order.id}` as any);
        }
      }, 350);
    } catch {
      Alert.alert('تعذر قبول الطلب', 'حدث خطأ أثناء قبول الطلب. حدّث القائمة وحاول مرة أخرى.');
    } finally {
      setAcceptingOrderId(null);
    }
  };

  const handleOpenWallet = () => router.push('/wallet' as any);
  const handleOpenActiveOrder = () => {
    if (!activeOrder?.id) return;
    try {
      router.push({ pathname: '/order/[id]', params: { id: String(activeOrder.id) } } as any);
    } catch {
      router.push(`/order/${activeOrder.id}` as any);
    }
  };

  // يعتمد على technician_status أولاً — يعمل حتى لو عمود technician_enabled غير منشور بعد
  const isAvailable = profile?.technician_status === 'available';

  const requestAgentCode = async () => {
    if (!profile?.id) return;
    setCodeLoading(true);
    try {
      const code = String(Math.floor(100000 + Math.random() * 900000));
      const expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const { error } = await supabase
        .from('profiles')
        .update({
          agent_topup_code: code,
          agent_topup_code_expires: expires,
        } as any)
        .eq('id', profile.id);
      if (error) throw error;
      setAgentCode(code);
      Alert.alert('رمز الشحن', `أعطِ هذا الرمز للوكيل خلال 15 دقيقة:\n${code}`);
    } catch (e: any) {
      Alert.alert('تعذر إنشاء الرمز', e.message || 'حاول لاحقاً');
    } finally {
      setCodeLoading(false);
    }
  };

  const visibleOffers = offers.filter((offer) => (
    !offer.service_categories?.length || !profile?.specialty || offer.service_categories.includes(profile.specialty)
  ));

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <View style={styles.headerTop}>
          <View>
            <Text style={[styles.greeting, { color: colors.subtext }]}>مرحباً،</Text>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
              <Text style={[styles.userName, { color: colors.text }]}>{profile?.full_name || 'فني'}</Text>
              {!!(profile?.tech_badge || profile?.level_code) && (
                <View style={[styles.levelBadge, {
                  backgroundColor:
                    (profile?.tech_badge || profile?.level_code) === 'gold' ? colors.accent :
                    (profile?.tech_badge || profile?.level_code) === 'silver' ? '#C0C0C0' :
                    '#CD7F32',
                }]}>
                  <Text style={styles.levelBadgeText}>
                    {(profile?.tech_badge || profile?.level_code) === 'gold' ? 'ذهبي' :
                     (profile?.tech_badge || profile?.level_code) === 'silver' ? 'فضي' : 'برونزي'}
                  </Text>
                </View>
              )}
            </View>
            {!!profile?.specialty && (
              <Text style={[styles.greeting, { color: colors.subtext, marginTop: 2 }]}>
                التخصص: {profile.specialty}
              </Text>
            )}
          </View>
          <View style={styles.headerRight}>
            <NotificationBell />
            <View style={[styles.brandBadge, { backgroundColor: colors.primaryLight }]}>
              <Star color={colors.primary} size={22} fill={colors.primary} />
              <Text style={[styles.brandText, { color: colors.primary }]}>{BRAND_NAME} {BRAND_LOGO}</Text>
            </View>
            <ThemeToggle compact />
          </View>
        </View>
        <AppButton
          variant="primary"
          onPress={handleToggleStatus}
          loading={statusUpdating}
          disabled={statusUpdating}
          accessibilityLabel={isAvailable ? 'تغيير الحالة إلى غير متصل' : 'تغيير الحالة إلى متاح'}
          style={[
            styles.statusToggleBtn,
            {
              backgroundColor: isAvailable ? '#16a34a' : '#475569',
            },
          ]}
        >
          <View style={styles.statusToggleInner}>
            <View style={[styles.statusKnob, { alignSelf: isAvailable ? 'flex-start' : 'flex-end', backgroundColor: '#fff' }]} />
            <Text style={styles.statusToggleLabel}>
              {statusUpdating ? '...' : isAvailable ? 'متاح لاستقبال الطلبات' : 'غير متصل — اضغط للتفعيل'}
            </Text>
          </View>
        </AppButton>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        scrollEventThrottle={16}
        onScroll={(e) => reportNativeScroll(e.nativeEvent.contentOffset.y)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
      >
        <View style={[styles.agentCodeCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 8 }]}>شحن عبر الوكيل</Text>
          <Text style={{ fontFamily: 'Cairo-Regular', fontSize: 12, color: colors.subtext, textAlign: 'right', marginBottom: 10, lineHeight: 20 }}>
            أنشئ رمزاً مؤقتاً وأعطِه للوكيل مع رقم هاتفك لإتمام شحن المحفظة.
          </Text>
          {agentCode ? (
            <Text style={{ fontFamily: 'Cairo-Bold', fontSize: 22, color: colors.primary, textAlign: 'center', letterSpacing: 4, marginBottom: 10 }}>
              {agentCode}
            </Text>
          ) : null}
          <AppButton
            variant="primary"
            loading={codeLoading}
            onPress={requestAgentCode}
            style={{ borderRadius: 14, paddingVertical: 12, alignItems: 'center' }}
          >
            <Text style={{ color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 14 }}>
              {agentCode ? 'إنشاء رمز جديد' : 'إنشاء رمز شحن للوكيل'}
            </Text>
          </AppButton>
        </View>
        {/* عروض والبانرات المتحركة والصورية الخاصة بالفنيين */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 0 }]}>العروض</Text>
          <AppButton onPress={() => router.push('/offers' as any)}>
            <Text style={[styles.viewOffersText, { color: colors.primary }]}>عرض الكل</Text>
          </AppButton>
        </View>
        {visibleOffers.map((offer) => (
          <View key={offer.id} style={[styles.offerBannerCard, { backgroundColor: colors.cardBg, borderColor: colors.accent }]}>
            {offer.image_url ? <Image source={{ uri: offer.image_url }} style={styles.offerBannerImage} resizeMode="cover" /> : null}
            <View style={styles.offerBannerContent}>
              <View style={styles.offerBannerTopRow}>
                <Tag color={colors.accent} size={22} />
                <Text style={styles.offerBannerTitle}>{offer.title}</Text>
              </View>
              <Text style={[styles.offerDescription, { color: colors.subtext }]}>
                {offer.technician_description || offer.description}
              </Text>
            </View>
          </View>
        ))}

        {profile?.verification_status === 'pending' && (
          <View style={[styles.pendingBanner, { backgroundColor: colors.promoBg, borderColor: colors.promoBorder }]}>
            <Clock color={colors.accent} size={20} />
            <Text style={[styles.pendingText, { color: colors.promoText }]}>
              حسابك قيد المراجعة من قبل الأدمن. سيتم تفعيلك بعد التوثيق.
            </Text>
          </View>
        )}

        {profile?.verification_status === 'rejected' && (
          <View style={[styles.rejectedBanner, { backgroundColor: colors.blockedBg, borderColor: colors.blockedBorder }]}>
            <AlertCircle color={colors.error} size={20} />
            <Text style={[styles.rejectedText, { color: colors.error }]}>
              تم رفض حسابك. تواصل مع الدعم لمزيد من المعلومات.
            </Text>
          </View>
        )}

        <AppButton
          onPress={handleOpenWallet}
          style={[styles.walletMiniCard, { backgroundColor: colors.walletCardBg }]}
          accessibilityLabel="فتح المحفظة"
        >
          <View style={styles.walletInfo}>
            <Text style={[styles.walletLabel, { color: 'rgba(255,255,255,0.8)' }]}>رصيد المحفظة</Text>
            <Text style={[styles.walletBalance, { color: colors.walletCardText }]}>{formatCurrency(effectiveBalance)}</Text>
          </View>
          <ChevronLeft color={colors.walletCardText} size={22} />
        </AppButton>

        <AppButton
          onPress={() => router.push('/my-reviews' as any)}
          variant="secondary"
          accessibilityLabel="تقييمات خدمتي"
          style={[styles.reviewsEntry, { backgroundColor: colors.cardBg, borderColor: colors.border }]}
        >
          <Text style={{ color: colors.text, fontFamily: 'Cairo-Bold', fontSize: 14 }}>⭐ تقييمات خدمتي</Text>
          <Text style={{ color: colors.subtext, fontFamily: 'Cairo-Regular', fontSize: 12 }}>عرض ملاحظات الزبائن</Text>
        </AppButton>

        {isBlocked && (
          <View style={[styles.blockedBanner, { backgroundColor: colors.blockedBg, borderColor: colors.blockedBorder }]}>
            <AlertCircle color={colors.error} size={20} />
            <Text style={[styles.blockedText, { color: colors.error }]}>
              رصيدك غير كافٍ ({formatCurrency(effectiveBalance)}) - لا يمكنك استقبال طلبات جديدة
            </Text>
          </View>
        )}

        {activeOrder && (
          <>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>الطلب الحالي</Text>
            <AppButton
              style={[styles.activeOrderCard, { backgroundColor: colors.cardBg, borderColor: colors.primary }]}
              onPress={handleOpenActiveOrder}
              variant="outline"
              accessibilityLabel="فتح الطلب الحالي"
            >
              <View style={styles.activeOrderHeader}>
                <View style={[styles.activeOrderIcon, { backgroundColor: colors.primary }]}>
                  <Wrench color="#fff" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.activeOrderService, { color: colors.text }]}>{activeOrder.service?.name}</Text>
                  <Text style={[styles.activeOrderCustomer, { color: colors.subtext }]}>{activeOrder.customer?.full_name}</Text>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: (ORDER_STATUS_COLORS as any)[activeOrder.status] + '20' || colors.primary + '20' }]}>
                  <Text style={[styles.statusTextBadge, { color: (ORDER_STATUS_COLORS as any)[activeOrder.status] || colors.primary }]}>
                    {ORDER_STATUS_LABELS[activeOrder.status]}
                  </Text>
                </View>
              </View>
            </AppButton>
            {activeOrder.location_lat != null && activeOrder.location_lng != null ? (
              <AppButton
                style={{
                  backgroundColor: '#EA580C',
                  borderRadius: 14,
                  paddingVertical: 12,
                  marginBottom: 16,
                  flexDirection: 'row-reverse',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
                onPress={() => {
                  try {
                    const destLat = Number(activeOrder.location_lat);
                    const destLng = Number(activeOrder.location_lng);
                    const origin =
                      profile?.location_lat != null && profile?.location_lng != null
                        ? `${profile.location_lat},${profile.location_lng}`
                        : null;
                    const url = origin
                      ? `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destLat},${destLng}&travelmode=driving`
                      : `https://www.google.com/maps/search/?api=1&query=${destLat},${destLng}`;
                    void Linking.openURL(url);
                  } catch (e) {
                    console.warn('open google maps home', e);
                  }
                }}
                accessibilityLabel="فتح موقع الزبون في خرائط Google"
              >
                <MapPin color="#fff" size={18} />
                <Text style={{ color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 14 }}>
                  فتح موقع الزبون في خرائط Google
                </Text>
              </AppButton>
            ) : null}
          </>
        )}

        {!activeOrder && isAvailable && !isBlocked && profile?.verification_status === 'approved' && (
          <>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>طلبات متاحة ({availableOrders.length})</Text>
            {loading ? (
              <Text style={[styles.loadingText, { color: colors.subtext }]}>جاري التحميل...</Text>
            ) : availableOrders.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={[styles.emptyText, { color: colors.subtext }]}>لا توجد طلبات جديدة حالياً</Text>
                <Text style={[styles.emptySubtext, { color: colors.subtext }]}>اسحب للتحديث للبحث عن طلبات جديدة</Text>
              </View>
            ) : (
              availableOrders.map((order) => {
                const Icon = getServiceIcon(order.service?.icon || 'wrench');
                const dist = profile?.location_lat && order.location_lat
                  ? calculateDistance(profile.location_lat, profile.location_lng!, order.location_lat, order.location_lng!)
                  : null;
                return (
                  <View key={order.id} style={[styles.orderCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
                    <View style={styles.orderHeader}>
                      <View style={[styles.orderIconBox, { backgroundColor: colors.iconBg }]}>
                        <Icon color={colors.primary} size={20} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.orderService, { color: colors.text }]}>{order.service?.name}</Text>
                        <Text style={[styles.orderTime, { color: colors.subtext }]}>{timeAgo(order.created_at)}</Text>
                      </View>
                    </View>
                    <View style={[styles.orderDetails, { borderTopColor: colors.border }]}>
                      <View style={styles.orderDetailRow}>
                        <MapPin color={colors.subtext} size={22} />
                        <Text style={[styles.orderDetailText, { color: colors.subtext }]}>{order.location_address || 'غير محدد'}</Text>
                      </View>
                      {dist && (
                        <View style={styles.orderDetailRow}>
                          <Text style={[styles.distText, { color: colors.primary }]}>على بعد {dist} كم</Text>
                        </View>
                      )}
                      {order.description ? (
                        <Text style={[styles.orderDesc, { color: colors.text }]} numberOfLines={2}>{order.description}</Text>
                      ) : null}
                    </View>
                    <View style={[styles.warrantyNote, { backgroundColor: colors.success + '12' }]}>
                      <ShieldCheck color={colors.success} size={22} />
                      <Text style={[styles.warrantyNoteText, { color: colors.success }]}>يلتزم بضمان 3 أيام على الصيانة</Text>
                    </View>
                    <AppButton
                      style={[styles.acceptBtn, { backgroundColor: colors.primary }]}
                      onPress={() => router.push({ pathname: '/order/[id]', params: { id: String(order.id) } } as any)}
                      variant="primary"
                      accessibilityLabel="عرض الطلب من الإشعار"
                    >
                      <Text style={styles.acceptBtnText}>عرض الطلب والرد</Text>
                    </AppButton>
                  </View>
                );
              })
            )}
          </>
        )}

        {!isAvailable && !activeOrder && profile?.verification_status === 'approved' && (
          <View style={styles.emptyBox}>
            <Text style={[styles.emptyText, { color: colors.subtext }]}>أنت غير متصل</Text>
            <Text style={[styles.emptySubtext, { color: colors.subtext }]}>فعّل حالة &quot;متاح&quot; لاستقبال الطلبات</Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  agentCodeCard: { borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 14 },
  container: { flex: 1 },
  header: { paddingTop: 50, paddingBottom: 16, paddingHorizontal: 16, borderBottomWidth: 1 },
  headerTop: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandBadge: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6 },
  brandText: { fontFamily: 'Cairo-Bold', fontSize: 12 },
  greeting: { fontFamily: 'Cairo-Regular', fontSize: 14, textAlign: 'right' },
  userName: { fontFamily: 'Cairo-Bold', fontSize: 20, textAlign: 'right' },
  statusToggleBtn: {
    borderRadius: 28,
    paddingHorizontal: 6,
    paddingVertical: 6,
    minWidth: 220,
    alignSelf: 'flex-start',
  },
  statusToggleInner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  statusKnob: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  statusToggleLabel: {
    color: '#fff',
    fontFamily: 'Cairo-Bold',
    fontSize: 13,
    flexShrink: 1,
  },
  statusToggle: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, alignSelf: 'flex-start' },
  statusAvailable: { backgroundColor: '#dcfce7' },
  statusOffline: { backgroundColor: '#f3f4f6' },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  statusText: { fontFamily: 'Cairo-Medium', fontSize: 13 },
  body: { padding: 16, paddingBottom: 40 },
  sectionHeaderRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitle: { fontFamily: 'Cairo-SemiBold', fontSize: 17, textAlign: 'right' },
  viewOffersText: { fontFamily: 'Cairo-Medium', fontSize: 12 },
  pendingBanner: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1 },
  pendingText: { flex: 1, fontFamily: 'Cairo-Regular', fontSize: 13, lineHeight: 20, textAlign: 'right' },
  rejectedBanner: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1 },
  rejectedText: { flex: 1, fontFamily: 'Cairo-Regular', fontSize: 13, lineHeight: 20, textAlign: 'right' },
  levelBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  levelBadgeText: { fontFamily: 'Cairo-Bold', fontSize: 11, color: '#0A0E17' },
  reviewsEntry: {
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 12,
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: 2,
  },
  walletMiniCard: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', borderRadius: 20, padding: 20, marginBottom: 16 },
  walletInfo: { alignItems: 'flex-end' },
  walletLabel: { fontFamily: 'Cairo-Regular', fontSize: 13, marginBottom: 4, textAlign: 'right' },
  walletBalance: { fontFamily: 'Cairo-Bold', fontSize: 24, textAlign: 'right' },
  blockedBanner: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1 },
  blockedText: { flex: 1, fontFamily: 'Cairo-Medium', fontSize: 13, textAlign: 'right' },
  offerBannerCard: { borderRadius: 16, marginBottom: 14, borderWidth: 1, overflow: 'hidden' },
  offerBannerImage: { width: '100%', height: 140 },
  offerBannerContent: { padding: 14 },
  offerBannerTopRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginBottom: 4 },
  offerBannerTitle: { fontFamily: 'Cairo-Bold', fontSize: 15, color: '#fff', textAlign: 'right' },
  offerDescription: { fontFamily: 'Cairo-Regular', fontSize: 13, textAlign: 'right' },
  activeOrderCard: { flexDirection: 'column', borderRadius: 20, padding: 16, marginBottom: 16, borderWidth: 2 },
  activeOrderHeader: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  activeOrderIcon: { width: 44, height: 44, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  activeOrderService: { fontFamily: 'Cairo-SemiBold', fontSize: 15, textAlign: 'right' },
  activeOrderCustomer: { fontFamily: 'Cairo-Regular', fontSize: 13, marginTop: 2, textAlign: 'right' },
  statusBadge: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  statusTextBadge: { fontFamily: 'Cairo-Medium', fontSize: 12 },
  loadingText: { fontSize: 14, textAlign: 'center', paddingVertical: 40 },
  emptyBox: { alignItems: 'center', paddingVertical: 60 },
  emptyText: { fontFamily: 'Cairo-Medium', fontSize: 16 },
  emptySubtext: { fontFamily: 'Cairo-Regular', fontSize: 13, marginTop: 4 },
  orderCard: { flexDirection: 'column', borderRadius: 20, padding: 16, marginBottom: 12, borderWidth: 1 },
  orderHeader: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, marginBottom: 10 },
  orderIconBox: { width: 40, height: 40, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  orderService: { fontFamily: 'Cairo-SemiBold', fontSize: 15, textAlign: 'right' },
  orderTime: { fontFamily: 'Cairo-Regular', fontSize: 12, marginTop: 2, textAlign: 'right' },
  orderDetails: { borderTopWidth: 1, paddingTop: 10, marginBottom: 12, gap: 6 },
  orderDetailRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  orderDetailText: { fontFamily: 'Cairo-Regular', fontSize: 13, textAlign: 'right' },
  distText: { fontFamily: 'Cairo-Medium', fontSize: 13 },
  orderDesc: { fontFamily: 'Cairo-Regular', fontSize: 13, lineHeight: 20, textAlign: 'right' },
  warrantyNote: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 10 },
  warrantyNoteText: { fontFamily: 'Cairo-Medium', fontSize: 12, textAlign: 'right' },
  acceptBtn: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, paddingVertical: 12 },
  acceptBtnText: { fontFamily: 'Cairo-Bold', fontSize: 14, color: '#fff' },
});
