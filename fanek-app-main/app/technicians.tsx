import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronLeft, Star, MapPin } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { AppInput } from '@/components/AppInput';
import { EmptyState } from '@/components/EmptyState';
import { UserAvatar } from '@/components/UserAvatar';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';
import { calculateDistance } from '@/lib/format';
import type { Profile } from '@/types/database';
import { Radius, Space, Typography } from '@/lib/design-system';

type TechnicianRow = Profile & { average_rating: number; review_count: number };

export default function TechniciansScreen() {
  const { profile } = useAuth();
  const { colors } = useTheme();
  const [technicians, setTechnicians] = useState<TechnicianRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadTechnicians = useCallback(async () => {
    try {
      setLoadError(null);
      const { data, error } = await supabase
        .from('technician_public_profiles')
        .select('*')
        .eq('technician_status', 'available')
        .limit(50);
      if (error) throw error;
      const rows = (data as Profile[]) || [];
      if (!rows.length) {
        setTechnicians([]);
        return;
      }

      const { data: reviews } = await supabase
        .from('reviews')
        .select('reviewed_id, rating')
        .in('reviewed_id', rows.map((row) => row.id));
      const ratings = new Map<string, number[]>();
      (reviews || []).forEach((review) => {
        const values = ratings.get(review.reviewed_id) || [];
        values.push(Number(review.rating));
        ratings.set(review.reviewed_id, values);
      });
      setTechnicians(
        rows.map((row) => {
          const values = ratings.get(row.id) || [];
          return {
            ...row,
            average_rating: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0,
            review_count: values.length,
          };
        })
      );
    } catch (error: any) {
      console.error('Technicians loading error:', error);
      setLoadError(error?.message || 'تعذر تحميل الفنيين');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadTechnicians();
  }, [loadTechnicians]);

  const visibleTechnicians = useMemo(() => {
    const query = search.trim();
    return technicians
      .filter(
        (technician) =>
          !query ||
          (technician.full_name || '').includes(query) ||
          (technician.specialty || '').includes(query)
      )
      .sort((a, b) => b.average_rating - a.average_rating);
  }, [technicians, search]);

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} accessibilityLabel="رجوع">
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.title, { color: colors.text }]}>مقارنة الفنيين</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={styles.searchWrap}>
        <AppInput
          value={search}
          onChangeText={setSearch}
          placeholder="ابحث بالاسم أو التخصص..."
          containerStyle={{ marginBottom: 0 }}
        />
      </View>

      <FlatList
        data={loading || loadError ? [] : visibleTechnicians}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadTechnicians();
            }}
            tintColor={colors.primary}
          />
        }
        ListEmptyComponent={
          loading ? (
            <Text style={[styles.hint, { color: colors.subtext }]}>جاري التحميل...</Text>
          ) : loadError ? (
            <EmptyState
              icon="⚠️"
              title="تعذر التحميل"
              description={loadError}
              actionLabel="إعادة المحاولة"
              onAction={() => {
                setRefreshing(true);
                loadTechnicians();
              }}
            />
          ) : (
            <EmptyState icon="🔧" title="لا يوجد فنيون متاحون" description="جرّب لاحقاً أو عدّل البحث." />
          )
        }
        renderItem={({ item: technician }) => {
          const dist =
            profile?.location_lat && technician.location_lat
              ? calculateDistance(
                  profile.location_lat,
                  profile.location_lng!,
                  technician.location_lat,
                  technician.location_lng!
                )
              : null;
          return (
            <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
              <UserAvatar name={technician.full_name} size={48} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[styles.name, { color: colors.text }]}>{technician.full_name || 'فني'}</Text>
                <Text style={[styles.meta, { color: colors.subtext }]}>{technician.specialty || 'تخصص عام'}</Text>
                <View style={styles.row}>
                  <Star color={colors.accent} size={14} fill={colors.accent} />
                  <Text style={[styles.meta, { color: colors.text }]}>
                    {technician.average_rating ? technician.average_rating.toFixed(1) : '—'} ({technician.review_count})
                  </Text>
                  {dist != null ? (
                    <>
                      <MapPin color={colors.subtext} size={14} />
                      <Text style={[styles.meta, { color: colors.subtext }]}>{dist.toFixed(1)} كم</Text>
                    </>
                  ) : null}
                </View>
              </View>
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
  searchWrap: { paddingHorizontal: Space.lg, paddingTop: Space.md },
  list: { padding: Space.lg, paddingBottom: 40, flexGrow: 1, gap: 10 },
  card: {
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Space.lg,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  name: { fontFamily: Typography.fontFamily.bold, fontSize: 15, textAlign: 'right' },
  meta: { fontFamily: Typography.fontFamily.regular, fontSize: 12, textAlign: 'right' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, marginTop: 2 },
  hint: { textAlign: 'center', marginTop: 40, fontFamily: Typography.fontFamily.regular },
});
