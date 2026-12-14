import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronLeft, Star } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { EmptyState } from '@/components/EmptyState';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';
import { Radius, Space, Typography } from '@/lib/design-system';

type ReviewRow = {
  id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  reviewed_id: string;
  reviewer_id: string;
  reviewer?: { full_name?: string | null } | null;
  reviewed?: { full_name?: string | null; role?: string | null } | null;
};

type TechAgg = {
  id: string;
  name: string;
  avg: number;
  count: number;
  reviews: ReviewRow[];
};

export default function AdminReviewsScreen() {
  const { colors } = useTheme();
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedTechId, setSelectedTechId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('reviews')
        .select(
          `id, rating, comment, created_at, reviewed_id, reviewer_id,
           reviewer:profiles!reviews_reviewer_id_fkey(full_name),
           reviewed:profiles!reviews_reviewed_id_fkey(full_name, role)`,
        )
        .order('created_at', { ascending: false })
        .limit(300);
      if (error) throw error;
      setRows((data as ReviewRow[]) || []);
    } catch (e) {
      console.warn('admin reviews', e);
      // مسار مبسّط بدون join إن فشلت العلاقات
      const { data } = await supabase
        .from('reviews')
        .select('id, rating, comment, created_at, reviewed_id, reviewer_id')
        .order('created_at', { ascending: false })
        .limit(300);
      setRows((data as ReviewRow[]) || []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const techList = useMemo(() => {
    const map = new Map<string, TechAgg>();
    rows.forEach((r) => {
      // تقييمات الفنيين فقط (من الزبائن)
      const role = (r.reviewed as any)?.role;
      if (role && role !== 'technician') return;
      const id = r.reviewed_id;
      const name = (r.reviewed as any)?.full_name || 'فني';
      const cur: TechAgg = map.get(id) || { id, name, avg: 0, count: 0, reviews: [] };
      cur.reviews.push(r);
      cur.count += 1;
      map.set(id, cur);
    });
    const list = Array.from(map.values()).map((t) => ({
      ...t,
      avg: t.reviews.reduce((s, r) => s + Number(r.rating || 0), 0) / (t.reviews.length || 1),
    }));
    // إن لم يُعرف الدور من join، اعرض كل reviewed
    if (!list.length && rows.length) {
      rows.forEach((r) => {
        const id = r.reviewed_id;
        const name = (r.reviewed as any)?.full_name || id.slice(0, 8);
        const cur: TechAgg = map.get(id) || { id, name, avg: 0, count: 0, reviews: [] };
        cur.reviews.push(r);
        cur.count += 1;
        map.set(id, cur);
      });
      return Array.from(map.values())
        .map((t) => ({
          ...t,
          avg: t.reviews.reduce((s, r) => s + Number(r.rating || 0), 0) / (t.reviews.length || 1),
        }))
        .sort((a, b) => b.count - a.count);
    }
    return list.sort((a, b) => b.count - a.count);
  }, [rows]);

  const selected = techList.find((t) => t.id === selectedTechId) || null;
  const visibleReviews = selected ? selected.reviews : rows;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton size="icon" onPress={() => router.back()} accessibilityLabel="رجوع">
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.title, { color: colors.text }]}>تقييمات الفنيين</Text>
        <View style={{ width: 40 }} />
      </View>

      <FlatList
        data={selected ? visibleReviews : techList}
        keyExtractor={(item: any) => item.id}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.primary} />
        }
        contentContainerStyle={{ padding: Space.lg, flexGrow: 1 }}
        ListHeaderComponent={
          selected ? (
            <AppButton variant="outline" onPress={() => setSelectedTechId(null)} style={{ marginBottom: 12 }}>
              <Text style={{ color: colors.primary, fontFamily: Typography.fontFamily.bold }}>← كل الفنيين</Text>
            </AppButton>
          ) : (
            <Text style={[styles.hint, { color: colors.subtext }]}>
              اختر فنياً لعرض كل تقييماته والملاحظات
            </Text>
          )
        }
        ListEmptyComponent={
          loading ? (
            <Text style={{ color: colors.subtext, textAlign: 'center', marginTop: 40 }}>جاري التحميل...</Text>
          ) : (
            <EmptyState icon="⭐" title="لا توجد تقييمات بعد" description="عندما يقيّم الزبائن الفنيين ستظهر هنا." />
          )
        }
        renderItem={({ item }: any) => {
          if (!selected) {
            const tech = item as TechAgg;
            return (
              <AppButton
                style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}
                onPress={() => setSelectedTechId(tech.id)}
              >
                <View style={{ flex: 1, alignItems: 'flex-end' }}>
                  <Text style={[styles.name, { color: colors.text }]}>{tech.name}</Text>
                  <View style={styles.row}>
                    <Star color={colors.accent} size={16} fill={colors.accent} />
                    <Text style={{ color: colors.text, fontFamily: Typography.fontFamily.bold }}>
                      {tech.avg.toFixed(1)}
                    </Text>
                    <Text style={{ color: colors.subtext }}>· {tech.count} تقييم</Text>
                  </View>
                </View>
              </AppButton>
            );
          }

          const review = item as ReviewRow;
          return (
            <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
              <View style={styles.row}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star
                    key={i}
                    size={16}
                    color={i < review.rating ? colors.accent : colors.border}
                    fill={i < review.rating ? colors.accent : 'transparent'}
                  />
                ))}
              </View>
              <Text style={[styles.comment, { color: colors.text }]}>
                {review.comment?.trim() || 'بدون ملاحظة'}
              </Text>
              <Text style={{ color: colors.subtext, fontSize: 12, marginTop: 6, textAlign: 'right' }}>
                من: {(review.reviewer as any)?.full_name || 'زبون'} ·{' '}
                {new Date(review.created_at).toLocaleDateString('ar-LY')}
              </Text>
            </View>
          );
        }}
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
  hint: { fontFamily: Typography.fontFamily.regular, fontSize: 13, textAlign: 'right', marginBottom: 12 },
  card: {
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Space.lg,
    marginBottom: 10,
    alignItems: 'stretch',
  },
  name: { fontFamily: Typography.fontFamily.bold, fontSize: 15, textAlign: 'right' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, marginTop: 6 },
  comment: { fontFamily: Typography.fontFamily.regular, fontSize: 14, textAlign: 'right', marginTop: 8, lineHeight: 22 },
});
