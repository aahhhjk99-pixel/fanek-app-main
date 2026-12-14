import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronLeft, Star } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { EmptyState } from '@/components/EmptyState';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';
import { Radius, Space, Typography } from '@/lib/design-system';

type ReviewRow = {
  id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  reviewer?: { full_name?: string | null } | null;
};

export default function MyReviewsScreen() {
  const { profile } = useAuth();
  const { colors } = useTheme();
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!profile?.id) return;
    try {
      const { data, error } = await supabase
        .from('reviews')
        .select(
          `id, rating, comment, created_at,
           reviewer:profiles!reviews_reviewer_id_fkey(full_name)`,
        )
        .eq('reviewed_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      setRows((data as ReviewRow[]) || []);
    } catch {
      const { data } = await supabase
        .from('reviews')
        .select('id, rating, comment, created_at')
        .eq('reviewed_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(100);
      setRows((data as ReviewRow[]) || []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profile?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const avg =
    rows.length > 0 ? rows.reduce((s, r) => s + Number(r.rating || 0), 0) / rows.length : 0;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton size="icon" onPress={() => router.back()} accessibilityLabel="رجوع">
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.title, { color: colors.text }]}>تقييمات خدمتي</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={[styles.summary, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <Star color={colors.accent} size={22} fill={colors.accent} />
        <Text style={[styles.avg, { color: colors.text }]}>{rows.length ? avg.toFixed(1) : '—'}</Text>
        <Text style={{ color: colors.subtext }}>من 5 · {rows.length} تقييم</Text>
      </View>

      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: Space.lg, flexGrow: 1 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.primary} />
        }
        ListEmptyComponent={
          loading ? (
            <Text style={{ color: colors.subtext, textAlign: 'center', marginTop: 40 }}>جاري التحميل...</Text>
          ) : (
            <EmptyState icon="⭐" title="لا توجد تقييمات بعد" description="بعد إكمال الطلبات سيظهر تقييم الزبائن هنا." />
          )
        }
        renderItem={({ item }) => (
          <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
            <View style={styles.stars}>
              {Array.from({ length: 5 }).map((_, i) => (
                <Star
                  key={i}
                  size={16}
                  color={i < item.rating ? colors.accent : colors.border}
                  fill={i < item.rating ? colors.accent : 'transparent'}
                />
              ))}
            </View>
            <Text style={[styles.comment, { color: colors.text }]}>
              {item.comment?.trim() || 'بدون ملاحظة'}
            </Text>
            <Text style={{ color: colors.subtext, fontSize: 12, marginTop: 6, textAlign: 'right' }}>
              {(item.reviewer as any)?.full_name || 'زبون'} · {new Date(item.created_at).toLocaleDateString('ar-LY')}
            </Text>
          </View>
        )}
      />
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
  title: { fontFamily: Typography.fontFamily.bold, fontSize: 18 },
  summary: {
    margin: Space.lg,
    marginBottom: 0,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Space.lg,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
  },
  avg: { fontFamily: Typography.fontFamily.bold, fontSize: 22 },
  card: { borderWidth: 1, borderRadius: Radius.lg, padding: Space.lg, marginBottom: 10 },
  stars: { flexDirection: 'row-reverse', gap: 4 },
  comment: { fontFamily: Typography.fontFamily.regular, fontSize: 14, textAlign: 'right', marginTop: 8, lineHeight: 22 },
});
