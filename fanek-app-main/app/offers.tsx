import { useCallback, useEffect, useState } from 'react';
import { Image, RefreshControl, FlatList, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronLeft, Tag } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { EmptyState } from '@/components/EmptyState';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';
import { CURRENCY } from '@/lib/constants';
import type { Offer } from '@/types/database';

export default function OffersScreen() {
  const { profile } = useAuth();
  const { colors } = useTheme();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadOffers = useCallback(async () => {
    if (!profile) return;
    try {
      setLoadError(null);
      const now = new Date().toISOString();
      const { data, error } = await supabase
        .from('offers')
        .select('*')
        .eq('active', true)
        .eq('target_type', profile.role === 'technician' ? 'technicians' : 'customers')
        .lte('starts_at', now)
        .or(`ends_at.is.null,ends_at.gt.${now}`)
        .order('created_at', { ascending: false });
      if (error) throw error;
      setOffers((data as Offer[]) || []);
    } catch (error: any) {
      console.error('Offers loading error:', error);
      setLoadError(error?.message || 'تعذر تحميل العروض');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profile]);

  useEffect(() => { loadOffers(); }, [loadOffers]);

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} accessibilityLabel="رجوع">
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.title, { color: colors.text }]}>العروض المتاحة</Text>
        <View style={{ width: 32 }} />
      </View>
      <FlatList
        data={loading || loadError ? [] : offers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.body, { flexGrow: 1 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadOffers(); }} tintColor={colors.primary} />}
        ListEmptyComponent={
          loading ? (
            <Text style={[styles.empty, { color: colors.subtext }]}>جاري تحميل العروض...</Text>
          ) : loadError ? (
            <EmptyState icon="⚠️" title="تعذر تحميل العروض" description={loadError} actionLabel="إعادة المحاولة" onAction={() => { setRefreshing(true); loadOffers(); }} />
          ) : (
            <EmptyState icon="🏷️" title="لا توجد عروض متاحة حاليًا" description="ستظهر العروض الجديدة هنا عند تفعيلها." />
          )
        }
        renderItem={({ item: offer }) => (
          <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.accent }]}>
            {offer.image_url ? <Image source={{ uri: offer.image_url }} style={styles.image} resizeMode="cover" /> : null}
            <View style={styles.content}>
              <View style={styles.row}>
                <Tag color={colors.accent} size={20} />
                <Text style={[styles.offerTitle, { color: colors.text }]}>{offer.title}</Text>
              </View>
              <Text style={[styles.description, { color: colors.subtext }]}>
                {profile?.role === 'technician' ? (offer.technician_description || offer.description) : (offer.customer_description || offer.description)}
              </Text>
              {offer.discount_amount > 0 ? <Text style={[styles.discount, { color: colors.primary }]}>خصم {offer.discount_amount} {CURRENCY}</Text> : null}
              {offer.ends_at ? <Text style={[styles.expiry, { color: colors.subtext }]}>ينتهي العرض: {new Date(offer.ends_at).toLocaleDateString('ar-LY')}</Text> : null}
            </View>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingTop: 50, paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: 'Cairo-Bold', fontSize: 18 },
  body: { padding: 16, paddingBottom: 36 },
  empty: { fontFamily: 'Cairo-Regular', fontSize: 14, textAlign: 'center', marginTop: 36 },
  card: { borderRadius: 18, borderWidth: 1, overflow: 'hidden', marginBottom: 16 },
  image: { width: '100%', height: 170 },
  content: { padding: 16 },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginBottom: 8 },
  offerTitle: { flex: 1, fontFamily: 'Cairo-Bold', fontSize: 16, textAlign: 'right' },
  description: { fontFamily: 'Cairo-Regular', fontSize: 13, lineHeight: 22, textAlign: 'right' },
  discount: { fontFamily: 'Cairo-Bold', fontSize: 14, textAlign: 'right', marginTop: 10 },
  expiry: { fontFamily: 'Cairo-Regular', fontSize: 11, textAlign: 'right', marginTop: 6 },
});
