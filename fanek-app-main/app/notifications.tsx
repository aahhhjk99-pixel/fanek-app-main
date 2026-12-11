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
};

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
    const targetType = profile?.role === 'technician' ? 'technicians' : profile?.role === 'customer' ? 'customers' : null;
    const audienceFilter = targetType ? `recipient_id.eq.${user.id},and(recipient_id.is.null,target_type.eq.${targetType})` : `recipient_id.eq.${user.id}`;
    const { data } = await supabase
      .from('notifications')
      .select('id,title,body,created_at,read_at,type')
      .or(audienceFilter)
      .order('created_at', { ascending: false })
      .limit(100);
    setRows((data as NotificationRow[]) || []);
    const readAt = new Date().toISOString();
    await supabase
      .from('notifications')
      .update({ read_at: readAt })
      .or(audienceFilter)
      .is('read_at', null);
    setRows((current) => current.map((row) => ({ ...row, read_at: row.read_at || readAt })));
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

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} accessibilityLabel="رجوع">
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.title, { color: colors.text }]}>الإشعارات</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : rows.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Bell color={colors.subtext} size={40} />
            <Text style={[styles.empty, { color: colors.subtext }]}>PLACEHOLDER_EMPTY حالياً</Text>
            <Text style={[styles.emptyHint, { color: colors.subtext }]}>
              ستظهر هنا تنبيهات الطلبات والعروض والرسائل من الإدارة
            </Text>
          </View>
        ) : (
          rows.map((row) => {
            const unread = !row.read_at;
            return (
              <View
                key={row.id}
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.cardBg,
                    borderColor: unread ? colors.primary : colors.border,
                    borderWidth: unread ? 1.5 : 1,
                  },
                ]}
              >
                <View style={styles.cardTop}>
                  {unread && <View style={[styles.dot, { backgroundColor: colors.primary }]} />}
                  <Text style={[styles.cardTitle, { color: colors.text }]}>{row.title}</Text>
                </View>
                <Text style={[styles.cardBody, { color: colors.subtext }]}>{row.body}</Text>
                <Text style={[styles.date, { color: colors.subtext }]}>
                  {new Date(row.created_at).toLocaleString('ar-LY')}
                </Text>
              </View>
            );
          })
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
  card: { borderRadius: 14, padding: 14 },
  cardTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  cardTitle: { fontFamily: 'Cairo-Bold', fontSize: 15, textAlign: 'right', flex: 1 },
  cardBody: { fontFamily: 'Cairo-Regular', fontSize: 13, marginTop: 6, textAlign: 'right', lineHeight: 20 },
  date: { fontFamily: 'Cairo-Regular', fontSize: 11, marginTop: 8, textAlign: 'right' },
  emptyWrap: { alignItems: 'center', marginTop: 60, gap: 10, paddingHorizontal: 24 },
  empty: { fontFamily: 'Cairo-Bold', fontSize: 16, textAlign: 'center' },
  emptyHint: { fontFamily: 'Cairo-Regular', fontSize: 13, textAlign: 'center', lineHeight: 20 },
});
