import { useCallback, useEffect, useState } from 'react';
import { router } from 'expo-router';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Bell, ChevronLeft } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { supabase } from '@/lib/supabase';
import { EmptyState } from '@/components/EmptyState';
import { useTheme } from '@/lib/theme-context';

type NotificationRow = {
  id: string;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
  type?: string | null;
  data?: Record<string, any> | null;
};

function resolveNotificationRoute(row: NotificationRow): string {
  const data = (row.data || {}) as Record<string, any>;
  const type = String(data.type || row.type || '').toLowerCase();
  const orderId = data.orderId || data.order_id || data.orderID;
  const path = data.path || data.route || data.url;

  if (typeof path === 'string' && path.startsWith('/')) return path;
  if (typeof orderId === 'string' && orderId) return `/order/${orderId}`;

  if (type.includes('wallet') || type.includes('recharge') || type.includes('topup')) return '/wallet';
  if (type.includes('chat') && orderId) return `/chat/${orderId}`;
  if (type.includes('offer')) return '/offers';
  if (type.includes('new_order') || type.includes('order')) {
    return orderId ? `/order/${orderId}` : '/(tabs)/orders';
  }
  if (type.includes('review') || type.includes('rating')) return '/my-reviews';

  return '/(tabs)/orders';
}

export default function NotificationsScreen() {
  const { colors } = useTheme();
  const [rows, setRows] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setLoading(false);
      return;
    }
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
    const targetType =
      profile?.role === 'technician' ? 'technicians' : profile?.role === 'customer' ? 'customers' : null;
    const audienceFilter = targetType
      ? `recipient_id.eq.${user.id},and(recipient_id.is.null,target_type.eq.${targetType})`
      : `recipient_id.eq.${user.id}`;

    const { data } = await supabase
      .from('notifications')
      .select('id,title,body,created_at,read_at,type,data')
      .or(audienceFilter)
      .order('created_at', { ascending: false })
      .limit(100);

    setRows((data as NotificationRow[]) || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const openNotification = async (row: NotificationRow) => {
    if (!row.read_at) {
      const readAt = new Date().toISOString();
      await supabase.from('notifications').update({ read_at: readAt }).eq('id', row.id);
      setRows((current) => current.map((r) => (r.id === row.id ? { ...r, read_at: readAt } : r)));
    }
    const route = resolveNotificationRoute(row);
    router.push(route as any);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton size="icon" onPress={() => router.back()} accessibilityLabel="رجوع">
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.title, { color: colors.text }]}>الإشعارات</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : rows.length === 0 ? (
          <View style={styles.emptyWrap}>
            <EmptyState icon="🔔" title="لا توجد إشعارات" description="ستظهر هنا تنبيهات الطلبات والمحفظة." />
          </View>
        ) : (
          rows.map((row) => (
            <AppButton
              key={row.id}
              onPress={() => openNotification(row)}
              style={[
                styles.card,
                {
                  backgroundColor: colors.cardBg,
                  borderColor: row.read_at ? colors.border : colors.primary,
                  borderWidth: 1,
                },
              ]}
              accessibilityLabel={row.title}
            >
              <View style={styles.cardTop}>
                {!row.read_at ? <View style={[styles.dot, { backgroundColor: colors.primary }]} /> : null}
                <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={2}>
                  {row.title}
                </Text>
                <Bell color={colors.subtext} size={16} />
              </View>
              <Text style={[styles.cardBody, { color: colors.subtext }]} numberOfLines={3}>
                {row.body}
              </Text>
              <Text style={[styles.date, { color: colors.subtext }]}>
                {new Date(row.created_at).toLocaleString('ar-LY')}
              </Text>
              <Text style={[styles.openHint, { color: colors.primary }]}>اضغط للفتح ←</Text>
            </AppButton>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingTop: 50,
    paddingBottom: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontFamily: 'Cairo-Bold', fontSize: 19 },
  body: { padding: 16, gap: 10, paddingBottom: 40 },
  card: { borderRadius: 14, padding: 14, alignItems: 'stretch' },
  cardTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  cardTitle: { fontFamily: 'Cairo-Bold', fontSize: 15, textAlign: 'right', flex: 1 },
  cardBody: { fontFamily: 'Cairo-Regular', fontSize: 13, marginTop: 6, textAlign: 'right', lineHeight: 20 },
  date: { fontFamily: 'Cairo-Regular', fontSize: 11, marginTop: 8, textAlign: 'right' },
  openHint: { fontFamily: 'Cairo-Bold', fontSize: 12, marginTop: 8, textAlign: 'left' },
  emptyWrap: { alignItems: 'center', marginTop: 60, gap: 10, paddingHorizontal: 24 },
});
