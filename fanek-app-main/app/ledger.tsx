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
import { ChevronLeft } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';
import { formatCurrency, formatDateTime } from '@/lib/format';
import type { LedgerEntry } from '@/types/database';

const PAGE_SIZE = 500;

const LEDGER_TYPE_LABELS: Record<string, string> = {
  earnings: 'أرباح',
  commission: 'عمولة',
  signup_bonus: 'مكافأة تسجيل',
  admin_credit: 'شحن من الإدارة',
  admin_debit: 'خصم من الإدارة',
  payout: 'سحب',
  recharge: 'شحن محفظة',
};

export default function LedgerScreen() {
  const { profile } = useAuth();
  const { colors } = useTheme();
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const loadLedger = useCallback(async () => {
    if (!profile) {
      setErrorMessage('تعذر العثور على بيانات الحساب. سجّل الدخول مجدداً.');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorMessage('');
      const allEntries: LedgerEntry[] = [];
      let offset = 0;
      let hasMore = true;

      while (hasMore) {
        const { data, error } = await supabase
          .from('financial_ledger')
          .select('*')
          .eq('technician_id', profile.id)
          .order('created_at', { ascending: false })
          .range(offset, offset + PAGE_SIZE - 1);
        if (error) throw error;

        const page = (data as LedgerEntry[]) || [];
        allEntries.push(...page);
        hasMore = page.length === PAGE_SIZE;
        offset += PAGE_SIZE;
      }

      setEntries(allEntries);
    } catch {
      setErrorMessage('تعذر تحميل السجل المالي. تحقق من اتصالك ثم أعد المحاولة.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profile]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const handleBack = () => router.back();
  const handleRefresh = () => {
    setRefreshing(true);
    return loadLedger();
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={handleBack} variant="outline" style={styles.backButton} accessibilityLabel="رجوع">
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.headerTitle, { color: colors.text }]}>السجل المالي</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
      >
        {loading ? (
          <ActivityIndicator size="large" color={colors.primary} style={styles.loading} />
        ) : errorMessage ? (
          <Text style={[styles.message, { color: colors.error }]}>{errorMessage}</Text>
        ) : entries.length === 0 ? (
          <Text style={[styles.message, { color: colors.subtext }]}>لا توجد حركات مالية</Text>
        ) : (
          entries.map((entry) => {
            const isPositive = entry.amount > 0;
            return (
              <View key={entry.id} style={[styles.entry, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
                <View style={[styles.amountBlock, { backgroundColor: isPositive ? '#16a34a18' : '#ef444418' }]}>
                  <Text style={[styles.amount, { color: isPositive ? colors.success : colors.error }]}>
                    {isPositive ? '+' : ''}{formatCurrency(entry.amount)}
                  </Text>
                  <Text style={[styles.balance, { color: colors.subtext }]}>{formatCurrency(entry.balance_after)}</Text>
                </View>
                <View style={styles.entryInfo}>
                  <Text style={[styles.type, { color: colors.text }]}>{LEDGER_TYPE_LABELS[entry.type] || entry.type}</Text>
                  <Text style={[styles.date, { color: colors.subtext }]}>{formatDateTime(entry.created_at)}</Text>
                  {entry.description ? (
                    <Text style={[styles.description, { color: colors.subtext }]}>{entry.description}</Text>
                  ) : null}
                </View>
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
    paddingBottom: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: { width: 44, height: 44 },
  headerTitle: { fontFamily: 'Cairo-Bold', fontSize: 20 },
  headerSpacer: { width: 44 },
  body: { padding: 16, paddingBottom: 32 },
  loading: { marginTop: 40 },
  message: { fontFamily: 'Cairo-Medium', fontSize: 14, textAlign: 'center', marginTop: 40 },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    gap: 12,
  },
  amountBlock: { alignItems: 'flex-end', borderRadius: 8, padding: 8 },
  amount: { fontFamily: 'Cairo-Bold', fontSize: 14 },
  balance: { fontFamily: 'Cairo-Regular', fontSize: 11, marginTop: 2 },
  entryInfo: { flex: 1, alignItems: 'flex-end' },
  type: { fontFamily: 'Cairo-SemiBold', fontSize: 14, textAlign: 'right' },
  date: { fontFamily: 'Cairo-Regular', fontSize: 12, marginTop: 2, textAlign: 'right' },
  description: { fontFamily: 'Cairo-Regular', fontSize: 12, marginTop: 2, textAlign: 'right' },
});
