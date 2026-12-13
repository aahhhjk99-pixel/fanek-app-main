import { useState, useEffect, useCallback } from 'react';
import { router } from 'expo-router';
import {
  View, Text, StyleSheet, FlatList, RefreshControl, Linking, Alert, Platform, Pressable,
} from 'react-native';
import { AppButton } from '@/components/AppButton';
import { MessageCircle, Phone, Trash2 } from 'lucide-react-native';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';
import { ORDER_STATUS_LABELS, ORDER_STATUS_COLORS } from '@/lib/constants';
import { timeAgo } from '@/lib/format';
import { getServiceIcon } from '@/components/ServiceIcon';
import { EmptyState } from '@/components/EmptyState';
import type { Order } from '@/types/database';
import { reportNativeScroll } from '@/lib/tab-bar-scroll';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Radius, Space, Typography } from '@/lib/design-system';

export default function OrdersScreen() {
  const { profile } = useAuth();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<string>('all');
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    if (!profile) return;

    try {
      setLoadError(null);
      // 1. جلب الطلبات المخفية الخاصة بهذا المستخدم فقط
      const { data: hiddenData } = await supabase
        .from('hidden_orders')
        .select('order_id')
        .eq('user_id', profile.id);

      const hiddenIds = hiddenData?.map((h) => h.order_id) || [];

      // 2. استعلام الطلبات مع استثناء المخفي منها
      let query = supabase.from('orders').select(`
        *,
        service:services(*),
        customer:profiles!orders_customer_id_fkey(*),
        technician:profiles!orders_technician_id_fkey(*)
      `);

      if (profile.role === 'customer') {
        query = query.eq('customer_id', profile.id);
      } else if (profile.role === 'technician') {
        query = query.eq('technician_id', profile.id);
      }

      if (hiddenIds.length > 0) {
        query = query.not('id', 'in', `(${hiddenIds.join(',')})`);
      }

      const { data, error } = await query.order('created_at', { ascending: false });
      if (error) throw error;

      setOrders((data as Order[]) || []);
    } catch (err: any) {
      console.error('Error loading orders:', err);
      setLoadError(err?.message || 'تعذر تحميل الطلبات');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profile]);

  useEffect(() => { loadOrders(); }, [loadOrders]);

  useEffect(() => {
    if (!profile) return;
    const channel = supabase.channel(`orders-list-${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        loadOrders();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile, loadOrders]);

  // تنفيذ عملية إخفاء/حذف الطلب المكتمل
  const executeDeleteOrder = async (orderId: string) => {
    if (!profile) return;

    // تحديث فوري للواجهة قبل استجابة السيرفر
    setOrders((prev) => prev.filter((o) => o.id !== orderId));

    try {
      const { error } = await supabase
        .from('hidden_orders')
        .insert({ user_id: profile.id, order_id: orderId });

      if (error) {
        // إعادة جلب البيانات في حال فشل الحذف
        loadOrders();
        const errorMsg = error.message || 'حدث خطأ أثناء حذف الطلب';
        if (Platform.OS === 'web') {
          window.alert(errorMsg);
        } else {
          Alert.alert('خطأ', errorMsg);
        }
      }
    } catch (err: any) {
      loadOrders();
      console.error('Delete order error:', err);
    }
  };

  // دالة تأكيد حذف الطلب المكتمل
  const handleDeleteCompletedOrder = (orderId: string) => {
    const title = 'حذف الطلب من السجل';
    const message = 'هل أنت متأكد من حذف هذا الطلب المكتمل من سجلك؟ (سيختفي من حسابك فقط ولن يؤثر على باقي الأطراف)';

    if (Platform.OS === 'web') {
      if (window.confirm(`${title}\n\n${message}`)) {
        executeDeleteOrder(orderId);
      }
    } else {
      Alert.alert(title, message, [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف',
          style: 'destructive',
          onPress: () => executeDeleteOrder(orderId),
        },
      ]);
    }
  };

  const filteredOrders = orders.filter((o) => {
    if (filter === 'all') return true;
    if (filter === 'active') return !['completed', 'cancelled'].includes(o.status);
    if (filter === 'completed') return o.status === 'completed';
    return true;
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <Text style={[styles.headerTitle, { color: colors.text }]}>
          {profile?.role === 'customer' ? 'طلباتي' : profile?.role === 'technician' ? 'الطلبات' : 'كل الطلبات'}
        </Text>
        <View style={styles.filterRow}>
          {[
            { id: 'all', label: 'الكل' },
            { id: 'active', label: 'نشطة' },
            { id: 'completed', label: 'مكتملة' },
          ].map((f) => (
            <AppButton
              key={f.id}
              style={[
                styles.filterChip,
                { backgroundColor: colors.chipBg, borderColor: colors.border },
                filter === f.id && { backgroundColor: colors.primary, borderColor: colors.primary }
              ]}
              size="sm"
              onPress={() => setFilter(f.id)}
              activeOpacity={0.7}
            >
              <Text style={[styles.filterText, { color: colors.chipText }, filter === f.id && { color: colors.chipActiveText }]}>
                {f.label}
              </Text>
            </AppButton>
          ))}
        </View>
      </View>

      <FlatList
        data={loading || loadError ? [] : filteredOrders}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24, flexGrow: 1 }]}
        scrollEventThrottle={16}
        onScroll={(e) => reportNativeScroll(e.nativeEvent.contentOffset.y)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadOrders(); }} tintColor={colors.primary} />}
        ListEmptyComponent={
          loading ? (
            <Text style={[styles.emptyText, { color: colors.subtext }]}>جاري التحميل...</Text>
          ) : loadError ? (
            <EmptyState
              icon="⚠️"
              title="تعذر تحميل الطلبات"
              description={loadError}
              actionLabel="إعادة المحاولة"
              onAction={() => { setRefreshing(true); loadOrders(); }}
            />
          ) : (
            <EmptyState
              icon="📋"
              title="لا توجد طلبات"
              description="عندما يتم إنشاء طلبات جديدة ستظهر هنا مع حالتها وتفاصيلها."
            />
          )
        }
        renderItem={({ item: order }) => {
            const Icon = getServiceIcon(order.service?.icon || 'wrench');
            const statusColor = ORDER_STATUS_COLORS[order.status] || colors.primary;
            return (
              <Pressable
                style={[styles.orderCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}
                onPress={() => router.push(`/order/${order.id}` as any)}
              >
                <View style={styles.orderHeader}>
                  <View style={[styles.orderIconBox, { backgroundColor: colors.iconBg }]}>
                    <Icon color={colors.primary} size={20} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.orderService, { color: colors.text }]} numberOfLines={1}>
                      {order.service?.name || 'خدمة'}
                    </Text>
                    <Text style={[styles.orderTime, { color: colors.subtext }]}>{timeAgo(order.created_at)}</Text>
                  </View>

                  {/* زر حذف الطلب للطلبات المكتملة */}
                  {order.status === 'completed' && (
                    <AppButton
                      style={styles.deleteBtn}
                      onPress={(e) => {
                        e?.stopPropagation?.();
                        handleDeleteCompletedOrder(order.id);
                      }}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      activeOpacity={0.6}
                    >
                      <Trash2 color="#ef4444" size={18} />
                    </AppButton>
                  )}

                  <View style={[styles.statusBadge, { backgroundColor: statusColor + '20' }]}>
                    <Text style={[styles.statusText, { color: statusColor }]}>
                      {ORDER_STATUS_LABELS[order.status] || order.status}
                    </Text>
                  </View>
                </View>

                <View style={[styles.orderDetails, { borderTopColor: colors.border }]}>
                  {profile?.role !== 'customer' && order.customer && (
                    <Text style={[styles.orderDetailText, { color: colors.subtext }]}>الزبون: {order.customer.full_name}</Text>
                  )}
                  {profile?.role !== 'technician' && order.technician && (
                    <Text style={[styles.orderDetailText, { color: colors.subtext }]}>الفني: {order.technician.full_name}</Text>
                  )}
                  {order.location_address ? (
                    <Text style={[styles.orderDetailText, { color: colors.subtext }]}>الموقع: {order.location_address}</Text>
                  ) : null}
                </View>

                {order.technician_id && (
                  <View style={styles.orderActions}>
                    <AppButton
                      style={[styles.chatBtn, { backgroundColor: colors.primaryLight }]}
                      onPress={(e) => {
                        e?.stopPropagation?.();
                        router.push(`/chat/${order.id}` as any);
                      }}
                      activeOpacity={0.7}
                    >
                      <MessageCircle color={colors.primary} size={16} />
                      <Text style={[styles.chatBtnText, { color: colors.primary }]}>محادثة</Text>
                    </AppButton>
                    {((profile?.role === 'customer' && order.technician) ||
                      (profile?.role === 'technician' && order.customer)) && (
                      <AppButton
                        style={[styles.callBtnSmall, { backgroundColor: colors.success + '15' }]}
                        onPress={(e) => {
                          e?.stopPropagation?.();
                          const phone = profile?.role === 'customer'
                            ? order.technician?.phone
                            : order.customer?.phone;
                          if (phone) Linking.openURL(`tel:${phone}`);
                        }}
                        activeOpacity={0.7}
                      >
                        <Phone color={colors.success} size={16} />
                        <Text style={[styles.callBtnText, { color: colors.success }]}>اتصال</Text>
                      </AppButton>
                    )}
                  </View>
                )}
              </Pressable>
            );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingTop: 14, paddingBottom: 12, paddingHorizontal: 16, borderBottomWidth: 1 },
  headerTitle: { fontFamily: Typography.fontFamily.bold, fontSize: Typography.size.xl, marginBottom: 12, textAlign: 'right' },
  filterRow: { flexDirection: 'row-reverse', gap: Space.sm },
  filterChip: { borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 4, borderWidth: 1 },
  filterText: { fontFamily: Typography.fontFamily.medium, fontSize: Typography.size.sm },
  body: { padding: Space.lg, paddingBottom: Space.xl },
  emptyBox: { alignItems: 'center', paddingVertical: 60 },
  emptyText: { fontFamily: 'Cairo-Regular', fontSize: 15 },
  orderCard: { flexDirection: 'column', borderRadius: Radius.lg, padding: Space.lg, marginBottom: Space.md, borderWidth: 1 },
  orderHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  orderIconBox: { width: 40, height: 40, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  orderService: { fontFamily: 'Cairo-SemiBold', fontSize: 15 },
  orderTime: { fontFamily: 'Cairo-Regular', fontSize: 12, marginTop: 2 },
  deleteBtn: { padding: 6, zIndex: 20, elevation: 3 },
  statusBadge: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  statusText: { fontFamily: 'Cairo-Medium', fontSize: 12 },
  orderDetails: { borderTopWidth: 1, paddingTop: 10, gap: 4 },
  orderDetailText: { fontFamily: 'Cairo-Regular', fontSize: 13 },
  orderActions: { flexDirection: 'row', gap: 8, marginTop: 10, zIndex: 20 },
  chatBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, zIndex: 20 },
  chatBtnText: { fontFamily: 'Cairo-Medium', fontSize: 13 },
  callBtnSmall: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, zIndex: 20 },
  callBtnText: { fontFamily: 'Cairo-Medium', fontSize: 13 },
});
