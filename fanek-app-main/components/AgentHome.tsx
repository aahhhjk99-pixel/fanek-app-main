import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Wallet, Users, ShieldCheck, Store } from 'lucide-react-native';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';

type AgentSummary = { shop_name: string; region: string; status: string; commission_rate: number; daily_limit: number; operation_limit: number };

export default function AgentHome() {
  const { profile } = useAuth();
  const { colors } = useTheme();
  const [agent, setAgent] = useState<AgentSummary | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!profile?.id) return;
    const [{ data: agentData }, { data: walletData }] = await Promise.all([
      supabase.from('agents').select('shop_name, region, status, commission_rate, daily_limit, operation_limit').eq('id', profile.id).maybeSingle(),
      supabase.from('agent_wallets').select('balance').eq('agent_id', profile.id).maybeSingle(),
    ]);
    setAgent(agentData as AgentSummary | null);
    setBalance(walletData?.balance == null ? null : Number(walletData.balance));
  }, [profile?.id]);

  useEffect(() => { load(); }, [load]);
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  if (!profile) return <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>;

  return (
    <ScrollView style={[styles.container, { backgroundColor: colors.bg }]} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}>
      <Text style={[styles.kicker, { color: colors.primary }]}>لوحة الوكيل</Text>
      <Text style={[styles.title, { color: colors.text }]}>مرحبًا {profile.full_name || 'وكيل FANEK'}</Text>
      <Text style={[styles.subtitle, { color: colors.subtext }]}>إدارة الحساب والعمليات المسموح بها من الإدارة</Text>
      <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <View style={styles.cardHeader}><Store color={colors.primary} size={22} /><Text style={[styles.cardTitle, { color: colors.text }]}>{agent?.shop_name || 'حساب وكيل'}</Text></View>
        <Text style={[styles.meta, { color: colors.subtext }]}>{agent?.region || 'المنطقة غير محددة'} · الحالة: {agent?.status || 'غير معروف'}</Text>
      </View>
      <View style={styles.grid}>
        <View style={[styles.stat, { backgroundColor: colors.cardBg, borderColor: colors.border }]}><Wallet color={colors.accent} size={21} /><Text style={[styles.statValue, { color: colors.text }]}>{balance == null ? '—' : balance.toFixed(2)}</Text><Text style={[styles.meta, { color: colors.subtext }]}>الرصيد</Text></View>
        <View style={[styles.stat, { backgroundColor: colors.cardBg, borderColor: colors.border }]}><Users color={colors.primary} size={21} /><Text style={[styles.statValue, { color: colors.text }]}>{agent?.operation_limit ?? '—'}</Text><Text style={[styles.meta, { color: colors.subtext }]}>حد العمليات</Text></View>
        <View style={[styles.stat, { backgroundColor: colors.cardBg, borderColor: colors.border }]}><ShieldCheck color={colors.success} size={21} /><Text style={[styles.statValue, { color: colors.text }]}>{agent?.commission_rate ?? '—'}%</Text><Text style={[styles.meta, { color: colors.subtext }]}>العمولة</Text></View>
      </View>
      <View style={[styles.notice, { backgroundColor: colors.primaryLight, borderColor: colors.primary }]}><Text style={[styles.noticeText, { color: colors.text }]}>عمليات الشحن والتحويل والاعتماد المالي تتم عبر الدوال المحمية وصلاحيات الإدارة فقط.</Text></View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 }, content: { padding: 20, paddingTop: 28, gap: 14 }, center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  kicker: { fontFamily: 'Cairo-Bold', fontSize: 14 }, title: { fontFamily: 'Cairo-Bold', fontSize: 26 }, subtitle: { fontFamily: 'Cairo-Regular', fontSize: 14, lineHeight: 22 },
  card: { borderWidth: 1, borderRadius: 18, padding: 18, gap: 7 }, cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 }, cardTitle: { fontFamily: 'Cairo-Bold', fontSize: 18 }, meta: { fontFamily: 'Cairo-Regular', fontSize: 12 },
  grid: { flexDirection: 'row', gap: 10 }, stat: { flex: 1, borderWidth: 1, borderRadius: 16, padding: 13, gap: 5 }, statValue: { fontFamily: 'Cairo-Bold', fontSize: 17 },
  notice: { borderWidth: 1, borderRadius: 14, padding: 14 }, noticeText: { fontFamily: 'Cairo-Regular', fontSize: 13, lineHeight: 22 },
});
