import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronLeft, Search, Star, MapPin } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';
import { calculateDistance } from '@/lib/format';
import { cacheFetch, CacheTTL, cacheInvalidate } from '@/lib/cache';
import { SkeletonList } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { PressableScale } from '@/components/ui/PressableScale';
import { Radii } from '@/lib/theme';
import type { Profile } from '@/types/database';

type TechnicianRow = Profile & { average_rating: number; review_count: number };

async function fetchTechniciansFromApi(): Promise<TechnicianRow[]> {
  const { data, error } = await supabase
    .from('technician_public_profiles')
    .select('*')
    .eq('technician_status', 'available')
    .limit(50);
  if (error) throw error;
  const rows = (data as Profile[]) || [];
  if (!rows.length) return [];

  const { data: reviews } = await supabase
    .from('reviews')
    .select('reviewed_id, rating')
    .in(
      'reviewed_id',
      rows.map((row) => row.id)
    );
  const ratings = new Map<string, number[]>();
  (reviews || []).forEach((review) => {
    const values = ratings.get(review.reviewed_id) || [];
    values.push(Number(review.rating));
    ratings.set(review.reviewed_id, values);
  });
  return rows.map((row) => {
    const values = ratings.get(row.id) || [];
    return {
      ...row,
      average_rating: values.length
        ? values.reduce((sum, value) => sum + value, 0) / values.length
        : 0,
      review_count: values.length,
    };
  });
}

export default function TechniciansScreen() {
  const { profile } = useAuth();
  const { colors } = useTheme();
  const [technicians, setTechnicians] = useState<TechnicianRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadTechnicians = useCallback(async (force = false) => {
    try {
      if (force) await cacheInvalidate('technicians:available');
      const { data } = await cacheFetch<TechnicianRow[]>({
        key: 'technicians:available',
        ttlMs: CacheTTL.technicians,
        fetcher: fetchTechniciansFromApi,
        staleWhileRevalidate: !force,
      });
      setTechnicians(data || []);
    } catch (error) {
      console.error('Technicians loading error:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { loadTechnicians(); }, [loadTechnicians]);

  const visibleTechnicians = useMemo(() => {
    const query = search.trim();
    return technicians
      .filter((technician) => !query || technician.full_name.includes(query) || technician.specialty?.includes(query))
      .sort((a, b) => b.average_rating - a.average_rating);
  }, [search, technicians]);

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} accessibilityLabel="رجوع"><ChevronLeft color={colors.text} size={24} /></AppButton>
        <Text style={[styles.title, { color: colors.text }]}>الفنيون القريبون</Text>
        <View style={{ width: 32 }} />
      </View>
      <View style={[styles.searchBox, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder }]}>
        <Search color={colors.subtext} size={19} />
        <TextInput
          style={[styles.searchInput, { color: colors.text }]}
          placeholder="ابحث بالاسم أو التخصص..."
          placeholderTextColor={colors.subtext}
          value={search}
          onChangeText={setSearch}
          textAlign="right"
        />
      </View>
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadTechnicians(true);
            }}
          />
        }
      >
        <Text style={[styles.helper, { color: colors.subtext }]}>قارن التقييم والمسافة قبل إنشاء طلب الخدمة.</Text>
        {loading ? <SkeletonList count={5} /> : null}
        {!loading && visibleTechnicians.length === 0 ? (
          <EmptyState
            variant={search.trim() ? 'search' : 'technicians'}
            actionLabel="تحديث"
            onAction={() => {
              setRefreshing(true);
              loadTechnicians(true);
            }}
          />
        ) : null}
        {visibleTechnicians.map((technician) => {
          const distance =
            profile?.location_lat &&
            technician.location_lat &&
            profile.location_lng &&
            technician.location_lng
              ? calculateDistance(
                  profile.location_lat,
                  profile.location_lng,
                  technician.location_lat,
                  technician.location_lng
                )
              : null;
          return (
            <PressableScale key={technician.id} haptic style={{ marginBottom: 12 }}>
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.cardBg,
                    borderColor: colors.border,
                    borderRadius: Radii.card,
                    marginBottom: 0,
                  },
                ]}
              >
                <View style={[styles.avatar, { backgroundColor: colors.iconBg }]}>
                  <Text style={[styles.avatarText, { color: colors.primary }]}>
                    {technician.full_name?.charAt(0) || 'ف'}
                  </Text>
                </View>
                <View style={styles.info}>
                  <Text style={[styles.name, { color: colors.text }]}>
                    {technician.full_name || 'فني'}
                  </Text>
                  <Text style={[styles.specialty, { color: colors.subtext }]}>
                    {technician.specialty || 'فني صيانة منزلية'}
                  </Text>
                  <View style={styles.metaRow}>
                    <View style={styles.metaItem}>
                      <Star color={colors.accent} size={15} fill={colors.accent} />
                      <Text style={[styles.meta, { color: colors.accent }]}>
                        {technician.review_count
                          ? `${technician.average_rating.toFixed(1)} (${technician.review_count})`
                          : 'جديد'}
                      </Text>
                    </View>
                    {distance !== null ? (
                      <View style={styles.metaItem}>
                        <MapPin color={colors.subtext} size={15} />
                        <Text style={[styles.meta, { color: colors.subtext }]}>{distance} كم</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
                <View style={[styles.availableDot, { backgroundColor: colors.success }]} />
              </View>
            </PressableScale>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingTop: 50, paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: 'Cairo-Bold', fontSize: 18 },
  searchBox: { margin: 16, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderRadius: 12, flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  searchInput: { flex: 1, fontFamily: 'Cairo-Regular', fontSize: 14, paddingVertical: 4 },
  body: { paddingHorizontal: 16, paddingBottom: 36 },
  helper: { fontFamily: 'Cairo-Regular', fontSize: 12, textAlign: 'right', marginBottom: 12 },
  empty: { fontFamily: 'Cairo-Regular', fontSize: 14, textAlign: 'center', marginTop: 36 },
  card: { borderRadius: 18, borderWidth: 1, padding: 14, marginBottom: 12, flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  avatar: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: 'Cairo-Bold', fontSize: 20 },
  info: { flex: 1, alignItems: 'flex-end' },
  name: { fontFamily: 'Cairo-Bold', fontSize: 15 },
  specialty: { fontFamily: 'Cairo-Regular', fontSize: 12, marginTop: 2 },
  metaRow: { flexDirection: 'row-reverse', gap: 12, marginTop: 7 },
  metaItem: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  meta: { fontFamily: 'Cairo-Medium', fontSize: 11 },
  availableDot: { width: 10, height: 10, borderRadius: 5 },
});
