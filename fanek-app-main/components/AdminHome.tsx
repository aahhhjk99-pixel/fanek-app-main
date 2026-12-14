import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  ClipboardList,
  DollarSign,
  Gift,
  Image as ImageIcon,
  ListChecks,
  MinusCircle,
  Wallet,
  Settings,
  Star,
  ShieldCheck,
  Store,
  Tag,
  TrendingUp,
  Users,
  Wrench,
} from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';
import { formatCurrency } from '@/lib/format';
import { BRAND_NAME } from '@/lib/constants';
import { reportNativeScroll } from '@/lib/tab-bar-scroll';

interface DashboardStats {
  customers: number;
  technicians: number;
  agents: number;
  orders: number;
  activeOrders: number;
  disputes: number;
  pendingTechnicians: number;
  commission: number;
}

const initialStats: DashboardStats = {
  customers: 0,
  technicians: 0,
  agents: 0,
  orders: 0,
  activeOrders: 0,
  disputes: 0,
  pendingTechnicians: 0,
  commission: 0,
};

export default function AdminHome() {
  const { profile } = useAuth();
  const { colors } = useTheme();
  const [stats, setStats] = useState(initialStats);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const [customers, technicians, agents, orders, activeOrders, disputes, pendingTechnicians, invoices] = await Promise.all([
        supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'customer'),
        supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'technician'),
        supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'agent'),
        supabase.from('orders').select('*', { count: 'exact', head: true }),
        supabase.from('orders').select('*', { count: 'exact', head: true }).not('status', 'in', '("completed","cancelled")'),
        supabase.from('disputes').select('*', { count: 'exact', head: true }).eq('status', 'open'),
        supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'technician').eq('verification_status', 'pending'),
        supabase.from('invoices').select('commission_amount, status').eq('status', 'paid').limit(500),
      ]);

      const commission = (invoices.data || []).reduce((sum, invoice) => sum + Number(invoice.commission_amount || 0), 0);
      setStats({
        customers: customers.count || 0,
        technicians: technicians.count || 0,
        agents: agents.count || 0,
        orders: orders.count || 0,
        activeOrders: activeOrders.count || 0,
        disputes: disputes.count || 0,
        pendingTechnicians: pendingTechnicians.count || 0,
        commission,
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const refresh = async () => {
    setRefreshing(true);
    await loadDashboard();
  };

  const go = (path: string) => router.push(path as never);

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={[styles.loadingText, { color: colors.subtext }]}>جاري تجهيز لوحة التحكم...</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
      onScroll={(event) => reportNativeScroll(event.nativeEvent.contentOffset.y)}
      scrollEventThrottle={16}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topBar}>
        <View>
          <Text style={[styles.eyebrow, { color: colors.accent }]}>لوحة الإدارة</Text>
          <Text style={[styles.greeting, { color: colors.text }]}>مرحبًا، {profile?.full_name || 'مدير النظام'}</Text>
          <Text style={[styles.subtitle, { color: colors.subtext }]}>إدارة وتشغيل {BRAND_NAME} من مكان واحد</Text>
        </View>
        <AppButton style={[styles.bellButton, { backgroundColor: colors.cardBg, borderColor: colors.border }]} onPress={() => go('/admin/notifications')}>
          <Bell color={colors.accent} size={26} />
          {stats.disputes > 0 ? <View style={[styles.notificationDot, { backgroundColor: colors.error }]} /> : null}
        </AppButton>
      </View>

      <View style={[styles.heroCard, { backgroundColor: colors.primary, borderColor: colors.primaryDark }]}>
        <View style={styles.heroCopy}>
          <View style={styles.heroLabelRow}>
            <ShieldCheck color={colors.accent} size={28} />
            <Text style={[styles.heroLabel, { color: colors.accent }]}>مركز القيادة</Text>
          </View>
          <Text style={[styles.heroTitle, { color: '#FFFFFF' }]}>كل ما يهمك عن التطبيق أمامك</Text>
          <Text style={[styles.heroText, { color: 'rgba(255,255,255,0.78)' }]}>تابع الطلبات، الحسابات، العروض والعمليات المالية بسرعة ووضوح.</Text>
        </View>
        <View style={[styles.heroMark, { borderColor: 'rgba(255,255,255,0.45)' }]}><Text style={[styles.heroMarkText, { color: '#FFFFFF' }]}>F</Text></View>
      </View>

      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>نظرة سريعة</Text>
        <Text style={[styles.sectionHint, { color: colors.subtext }]}>تحديث مباشر</Text>
      </View>
      <View style={styles.statsGrid}>
        <StatCard icon={<Users color="#8AB4FF" size={26} />} value={stats.customers} label="الزبائن" colors={colors} onPress={() => go('/admin/users')} />
        <StatCard icon={<Wrench color="#72D59B" size={26} />} value={stats.technicians} label="الفنيون" colors={colors} onPress={() => go('/admin/users')} />
        <StatCard icon={<ClipboardList color="#B5A4FF" size={26} />} value={stats.orders} label="كل الطلبات" colors={colors} onPress={() => go('/(tabs)/orders')} />
        <StatCard icon={<TrendingUp color={colors.accent} size={26} />} value={stats.activeOrders} label="طلبات نشطة" colors={colors} onPress={() => go('/(tabs)/orders')} />
      </View>

      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>الوصول السريع</Text>
        <Text style={[styles.sectionHint, { color: colors.subtext }]}>إدارة كاملة</Text>
      </View>
      <View style={styles.actionsGrid}>
        <ActionCard icon={<Users color={colors.accent} size={28} />} title="المستخدمون" hint="حسابات وصلاحيات" colors={colors} onPress={() => go('/admin/users')} />
        <ActionCard icon={<Store color="#B5A4FF" size={28} />} title="الوكلاء" hint={`${stats.agents} حسابات`} colors={colors} onPress={() => go('/admin/agents')} />
        <ActionCard icon={<Tag color="#72D59B" size={28} />} title="العروض" hint="خصومات وحملات" colors={colors} onPress={() => go('/admin/offers')} />
        <ActionCard icon={<ImageIcon color="#F59E0B" size={28} />} title="البنرات" hint="إعلانات متحركة" colors={colors} onPress={() => go('/admin/banners')} />
        <ActionCard icon={<ListChecks color="#8AB4FF" size={28} />} title="الخدمات" hint="التصنيفات والأسعار" colors={colors} onPress={() => go('/admin/services')} />
        <ActionCard icon={<DollarSign color={colors.accent} size={28} />} title="المالية" hint={formatCurrency(stats.commission)} colors={colors} onPress={() => go('/admin/financials')} />
        <ActionCard icon={<Wallet color="#22C55E" size={28} />} title="طلبات الشحن" hint="مراجعة الشحن" colors={colors} onPress={() => go('/admin/recharges')} />
        <ActionCard icon={<MinusCircle color="#EF4444" size={28} />} title="الخصومات" hint="خصم من محافظ الفنيين" colors={colors} onPress={() => go('/admin/deductions')} />
        <ActionCard icon={<Star color="#FBBF24" size={28} />} title="التقييمات" hint="تقييمات وملاحظات الفنيين" colors={colors} onPress={() => go('/admin/reviews')} />
        <ActionCard icon={<Settings color="#A8B2C5" size={28} />} title="الإعدادات" hint="الضمان والمعاينة" colors={colors} onPress={() => go('/admin/support-config')} />
      </View>

      <View style={styles.alertsRow}>
        <AppButton style={[styles.alertCard, { backgroundColor: colors.cardBg, borderColor: stats.disputes > 0 ? '#6B2A2A' : colors.border }]} onPress={() => go('/admin/disputes')}>
          <View style={[styles.alertIcon, { backgroundColor: stats.disputes > 0 ? '#4A1D24' : '#252118' }]}><AlertTriangle color={stats.disputes > 0 ? colors.error : colors.accent} size={24} /></View>
          <View style={styles.alertCopy}><Text style={[styles.alertValue, { color: colors.text }]}>{stats.disputes}</Text><Text style={[styles.alertLabel, { color: colors.subtext }]}>نزاعات مفتوحة</Text></View>
          <ArrowLeft color={colors.subtext} size={18} />
        </AppButton>
        <AppButton style={[styles.alertCard, { backgroundColor: colors.cardBg, borderColor: stats.pendingTechnicians > 0 ? '#5A481C' : colors.border }]} onPress={() => go('/admin/users')}>
          <View style={[styles.alertIcon, { backgroundColor: '#2D2818' }]}><Wrench color={colors.accent} size={24} /></View>
          <View style={styles.alertCopy}><Text style={[styles.alertValue, { color: colors.text }]}>{stats.pendingTechnicians}</Text><Text style={[styles.alertLabel, { color: colors.subtext }]}>فنيون بانتظار التوثيق</Text></View>
          <ArrowLeft color={colors.subtext} size={18} />
        </AppButton>
      </View>

      <AppButton style={[styles.offerBanner, { backgroundColor: colors.primaryLight, borderColor: colors.border }]} onPress={() => go('/admin/offers')}>
        <View style={[styles.offerIcon, { backgroundColor: colors.primary }]}><Gift color="#FFFFFF" size={28} /></View>
        <View style={styles.offerCopy}><Text style={[styles.offerTitle, { color: colors.text }]}>أنشئ عرضًا جديدًا</Text><Text style={[styles.offerText, { color: colors.subtext }]}>وصل عروضك للزبائن والفنيين</Text></View>
        <ArrowLeft color={colors.primary} size={28} />
      </AppButton>
    </ScrollView>
  );
}

function StatCard({ icon, value, label, colors, onPress }: { icon: React.ReactNode; value: number; label: string; colors: ReturnType<typeof useTheme>['colors']; onPress: () => void }) {
  return <AppButton style={[styles.statCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]} onPress={onPress}><View style={styles.statIcon}>{icon}</View><Text style={[styles.statValue, { color: colors.text }]}>{value}</Text><Text style={[styles.statLabel, { color: colors.subtext }]}>{label}</Text></AppButton>;
}

function ActionCard({ icon, title, hint, colors, onPress }: { icon: React.ReactNode; title: string; hint: string; colors: ReturnType<typeof useTheme>['colors']; onPress: () => void }) {
  return <AppButton style={[styles.actionCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]} onPress={onPress}><View style={styles.actionIcon}>{icon}</View><Text style={[styles.actionTitle, { color: colors.text }]}>{title}</Text><Text style={[styles.actionHint, { color: colors.subtext }]} numberOfLines={1}>{hint}</Text></AppButton>;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 18, paddingTop: 24, paddingBottom: 42, gap: 16 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { fontFamily: 'Cairo-Medium', marginTop: 12 },
  topBar: { flexDirection: 'row-reverse', alignItems: 'flex-start', justifyContent: 'space-between' },
  eyebrow: { fontFamily: 'Cairo-Bold', fontSize: 13, textAlign: 'right' },
  greeting: { fontFamily: 'Cairo-Bold', fontSize: 24, textAlign: 'right', marginTop: 2 },
  subtitle: { fontFamily: 'Cairo-Regular', fontSize: 12, textAlign: 'right', marginTop: 2 },
  bellButton: { width: 46, height: 46, borderRadius: 15, borderWidth: 1, position: 'relative' },
  notificationDot: { position: 'absolute', top: 9, right: 9, width: 7, height: 7, borderRadius: 4 },
  heroCard: { minHeight: 145, borderRadius: 22, borderWidth: 1, padding: 20, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  heroCopy: { flex: 1, alignItems: 'flex-end' },
  heroLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroLabel: { fontFamily: 'Cairo-Bold', fontSize: 12 },
  heroTitle: { color: '#FFFFFF', fontFamily: 'Cairo-Bold', fontSize: 20, textAlign: 'right', marginTop: 8 },
  heroText: { fontFamily: 'Cairo-Regular', fontSize: 12, lineHeight: 21, textAlign: 'right', marginTop: 4 },
  heroMark: { width: 70, height: 70, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: 14, transform: [{ rotate: '-8deg' }] },
  heroMarkText: { fontFamily: 'Cairo-Bold', fontSize: 48 },
  sectionHeader: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  sectionTitle: { fontFamily: 'Cairo-Bold', fontSize: 17, textAlign: 'right' },
  sectionHint: { fontFamily: 'Cairo-Regular', fontSize: 11 },
  statsGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10 },
  statCard: { flexDirection: 'column', width: '48%', minHeight: 112, borderRadius: 17, borderWidth: 1, padding: 13, alignItems: 'flex-end' },
  statIcon: { alignSelf: 'flex-start', marginBottom: 6 },
  statValue: { fontFamily: 'Cairo-Bold', fontSize: 23, textAlign: 'right' },
  statLabel: { fontFamily: 'Cairo-Regular', fontSize: 12, textAlign: 'right' },
  actionsGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10 },
  actionCard: { flexDirection: 'column', width: '31.5%', minHeight: 112, borderRadius: 16, borderWidth: 1, padding: 11, alignItems: 'flex-end' },
  actionIcon: { alignSelf: 'flex-start', marginBottom: 10 },
  actionTitle: { fontFamily: 'Cairo-Bold', fontSize: 13, textAlign: 'right' },
  actionHint: { fontFamily: 'Cairo-Regular', fontSize: 10, textAlign: 'right', marginTop: 2 },
  alertsRow: { flexDirection: 'row-reverse', gap: 10 },
  alertCard: { flex: 1, minHeight: 76, borderRadius: 16, borderWidth: 1, padding: 11, flexDirection: 'row-reverse', alignItems: 'center', gap: 9 },
  alertIcon: { width: 35, height: 35, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  alertCopy: { flex: 1, alignItems: 'flex-end' },
  alertValue: { fontFamily: 'Cairo-Bold', fontSize: 17 },
  alertLabel: { fontFamily: 'Cairo-Regular', fontSize: 10, textAlign: 'right' },
  offerBanner: { minHeight: 72, borderRadius: 18, borderWidth: 1, padding: 14, flexDirection: 'row-reverse', alignItems: 'center', gap: 11 },
  offerIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  offerCopy: { flex: 1, alignItems: 'flex-end' },
  offerTitle: { fontFamily: 'Cairo-Bold', fontSize: 15, textAlign: 'right' },
  offerText: { fontFamily: 'Cairo-Regular', fontSize: 11, textAlign: 'right' },
});
