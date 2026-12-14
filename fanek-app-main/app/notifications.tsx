import { useCallback, useEffect, useState } from 'react';
import { router } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Bell, ChevronLeft, ChevronLeft as OpenIcon } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { supabase } from '@/lib/supabase';
import { EmptyState } from '@/components/EmptyState';
import { useTheme } from '@/lib/theme-context';
import { Radius, Space, Typography } from '@/lib/design-system';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type NotificationRow = {
  id: string;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
  type?: string | null;
  data?: Record<string, any> | null;
};

function parseData(raw: any): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? raw : {};
}

function extractOrderId(data: Record<string, any>): string | null {
  const candidates = [data.orderId, data.order_id, data.orderID, data.id];
  for (const value of candidates) {
    if (typeof value === 'string' && value.length >= 8) return value;
  }
  return null;
}

function resolveNotificationRoute(row: NotificationRow): string {
  const data = parseData(row.data);
  const type = String(data.type || row.type || row.title || '').toLowerCase();
  const orderId = extractOrderId(data);
  const path = data.path || data.route || data.url;

  if (typeof path === 'string' && path.startsWith('/')) return path;
  if (orderId) return `/order/${orderId}`;

  if (type.includes('wallet') || type.includes('recharge') || type.includes('topup') || type.includes('شحن')) {
    return '/wallet';
  }
  if (type.includes('chat') && orderId) return `/chat/${orderId}`;
  if (type.includes('offer') || type.includes('عرض')) return '/offers';
  if (type.includes('new_order') || type.includes('طلب') || type.includes('order')) {
    // إن لم يوجد orderId نرجع للرئيسية حيث تظهر الطلبات المتاحة
    return '/(tabs)';
  }
  if (type.includes('review') || type.includes('rating') || type.includes('تقييم')) return '/my-reviews';

  return '/(tabs)';
}

function formatWhen(iso: string): string {
  try {
    return new Date(iso).toLocaleString('ar-LY', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function NotificationsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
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
    router.push(resolveNotificationRoute(row) as any);
  };

  const unreadCount = rows.filter((r) => !r.read_at).length;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.headerBg,
            borderBottomColor: colors.border,
            paddingTop: Math.max(insets.top, 12) + 8,
          },
        ]}
      >
        <AppButton size="icon" variant="ghost" onPress={() => router.back()} accessibilityLabel="رجوع">
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <View style={styles.headerCenter}>
          <Text style={[styles.title, { color: colors.text }]}>الإشعارات</Text>
          {unreadCount > 0 ? (
            <Text style={[styles.subtitle, { color: colors.subtext }]}>{unreadCount} غير مقروء</Text>
          ) : null}
        </View>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, { paddingBottom: 40 + insets.bottom }]}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <EmptyState
                icon="🔔"
                title="لا توجد إشعارات"
                description="ستظهر هنا تنبيهات الطلبات والمحفظة والتقييمات."
              />
            </View>
          }
          renderItem={({ item: row }) => {
            const unread = !row.read_at;
            return (
              <Pressable
                onPress={() => openNotification(row)}
                style={({ pressed }) => [
                  styles.card,
                  {
                    backgroundColor: unread ? colors.primaryLight || colors.cardBg : colors.cardBg,
                    borderColor: unread ? colors.primary : colors.border,
                    opacity: pressed ? 0.92 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={row.title}
              >
                <View style={styles.cardHeader}>
                  <View
                    style={[
                      styles.iconBubble,
                      { backgroundColor: unread ? colors.primary : colors.inputBg || colors.border },
                    ]}
                  >
                    <Bell color={unread ? '#fff' : colors.subtext} size={18} />
                  </View>
                  <View style={styles.cardHeaderText}>
                    <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={2}>
                      {row.title}
                    </Text>
                    <Text style={[styles.date, { color: colors.subtext }]}>{formatWhen(row.created_at)}</Text>
                  </View>
                  {unread ? <View style={[styles.unreadDot, { backgroundColor: colors.primary }]} /> : null}
                </View>

                {row.body ? (
                  <Text style={[styles.cardBody, { color: colors.subtext }]} numberOfLines={3}>
                    {row.body}
                  </Text>
                ) : null}

                <View style={styles.cardFooter}>
                  <Text style={[styles.openHint, { color: colors.primary }]}>افتح التفاصيل</Text>
                  <OpenIcon color={colors.primary} size={16} />
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingBottom: 14,
    paddingHorizontal: Space.lg,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerCenter: { flex: 1, alignItems: 'center', gap: 2 },
  title: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: 18,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 12,
    textAlign: 'center',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: {
    paddingHorizontal: Space.lg,
    paddingTop: Space.lg,
    gap: Space.md,
    flexGrow: 1,
  },
  card: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Space.lg,
    marginBottom: Space.md,
  },
  cardHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    gap: Space.md,
  },
  iconBubble: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHeaderText: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  cardTitle: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: 15,
    textAlign: 'right',
    lineHeight: 22,
  },
  date: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 11,
    textAlign: 'right',
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 6,
  },
  cardBody: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 13,
    textAlign: 'right',
    lineHeight: 22,
    marginTop: Space.md,
  },
  cardFooter: {
    marginTop: Space.md,
    paddingTop: Space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(148,163,184,0.35)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 4,
  },
  openHint: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: 12,
  },
  emptyWrap: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    paddingHorizontal: 24,
  },
});
