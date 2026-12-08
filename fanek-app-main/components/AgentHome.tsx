import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Alert,
} from 'react-native';
import { Wallet, Users, ShieldCheck, Store, Search, Send, History } from 'lucide-react-native';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';
import { AppButton } from '@/components/AppButton';
import { formatCurrency } from '@/lib/format';
import { normalizeLibyaPhone, isValidLibyaPhone } from '@/lib/phone';
import { reportNativeScroll } from '@/lib/tab-bar-scroll';

type AgentSummary = {
  shop_name: string;
  region: string;
  status: string;
  commission_rate: number;
  daily_limit: number;
  operation_limit: number;
};

type TechHit = {
  id: string;
  full_name: string;
  phone: string | null;
  specialty: string;
};

type AgentOp = {
  id: string;
  amount: number;
  created_at: string;
  technician_id: string;
  note: string | null;
};

export default function AgentHome() {
  const { profile } = useAuth();
  const { colors } = useTheme();
  const [agent, setAgent] = useState<AgentSummary | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [phoneQuery, setPhoneQuery] = useState('');
  const [amount, setAmount] = useState('');
  const [foundTech, setFoundTech] = useState<TechHit | null>(null);
  const [searching, setSearching] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [ops, setOps] = useState<AgentOp[]>([]);
  const [confirmCode, setConfirmCode] = useState('');

  const load = useCallback(async () => {
    if (!profile?.id) return;
    const [{ data: agentData }, { data: walletData }, { data: opsData }] = await Promise.all([
      supabase
        .from('agents')
        .select('shop_name, region, status, commission_rate, daily_limit, operation_limit')
        .eq('id', profile.id)
        .maybeSingle(),
      supabase.from('agent_wallets').select('balance').eq('agent_id', profile.id).maybeSingle(),
      supabase
        .from('agent_operations')
        .select('id, amount, created_at, technician_id, note')
        .eq('agent_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(15),
    ]);
    setAgent(agentData as AgentSummary | null);
    setBalance(walletData?.balance == null ? null : Number(walletData.balance));
    setOps((opsData as AgentOp[]) || []);
  }, [profile?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const searchTechnician = async () => {
    const clean = phoneQuery.trim();
    if (!clean) {
      Alert.alert('تنبيه', 'أدخل رقم هاتف الفني');
      return;
    }
    setSearching(true);
    setFoundTech(null);
    try {
      const normalized = isValidLibyaPhone(clean) ? normalizeLibyaPhone(clean) : clean;
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, phone, specialty')
        .eq('role', 'technician')
        .or(`phone.eq.${normalized},phone.eq.${clean}`)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        Alert.alert('غير موجود', 'لا يوجد فني بهذا الرقم');
        return;
      }
      setFoundTech(data as TechHit);
    } catch (e: any) {
      Alert.alert('خطأ', e.message || 'فشل البحث');
    } finally {
      setSearching(false);
    }
  };

  const submitTopUp = async () => {
    if (!profile?.id || !foundTech) {
      Alert.alert('تنبيه', 'ابحث عن فني أولاً');
      return;
    }
    const value = parseFloat(amount);
    if (!Number.isFinite(value) || value <= 0) {
      Alert.alert('تنبيه', 'أدخل مبلغاً صحيحاً');
      return;
    }
    if (agent?.operation_limit && value > Number(agent.operation_limit)) {
      Alert.alert('تجاوز الحد', `الحد الأقصى للعملية ${agent.operation_limit}`);
      return;
    }
    setSubmitting(true);
    try {
      // التحقق من رمز الفني إن أُدخل
      if (confirmCode.trim()) {
        const { data: techProf } = await supabase
          .from('profiles')
          .select('agent_topup_code, agent_topup_code_expires')
          .eq('id', foundTech.id)
          .maybeSingle();
        const code = (techProf as any)?.agent_topup_code;
        const exp = (techProf as any)?.agent_topup_code_expires;
        if (code && code !== confirmCode.trim()) {
          Alert.alert('رمز غير صحيح', 'رمز التأكيد لا يطابق الرمز لدى الفني');
          setSubmitting(false);
          return;
        }
        if (exp && new Date(exp) < new Date()) {
          Alert.alert('انتهت صلاحية الرمز', 'اطلب من الفني إنشاء رمز جديد');
          setSubmitting(false);
          return;
        }
      }

      const { data, error } = await supabase.rpc('agent_topup_technician', {
        p_agent_id: profile.id,
        p_technician_id: foundTech.id,
        p_amount: value,
        p_confirm_code: confirmCode.trim() || null,
      });
      if (error) {
        // مسار بديل: تسجيل طلب فقط للمراجعة
        const { error: insErr } = await supabase.from('agent_operations').insert({
          agent_id: profile.id,
          technician_id: foundTech.id,
          amount: value,
          note: confirmCode.trim() ? `رمز: ${confirmCode.trim()}` : 'طلب شحن من الوكيل',
          status: 'pending',
        });
        if (insErr) throw error;
        Alert.alert('تم', 'تم إرسال طلب الشحن للمراجعة من الإدارة');
      } else {
        const ok = (data as { success?: boolean } | null)?.success !== false;
        if (!ok) throw new Error((data as { message?: string } | null)?.message || 'فشل الشحن');
        Alert.alert('تم', 'تم شحن محفظة الفني بنجاح');
      }
      setAmount('');
      setConfirmCode('');
      setFoundTech(null);
      setPhoneQuery('');
      await load();
    } catch (e: any) {
      Alert.alert('خطأ', e.message || 'تعذر إتمام العملية');
    } finally {
      setSubmitting(false);
    }
  };

  if (!profile) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      onScroll={(e) => reportNativeScroll(e.nativeEvent.contentOffset.y)}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
    >
      <Text style={[styles.kicker, { color: colors.primary }]}>لوحة الوكيل</Text>
      <Text style={[styles.title, { color: colors.text }]}>مرحبًا {profile.full_name || 'وكيل فنّيك'}</Text>
      <Text style={[styles.subtitle, { color: colors.subtext }]}>شحن محفظة الفنيين ومتابعة العمليات</Text>

      <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <View style={styles.cardHeader}>
          <Store color={colors.primary} size={22} />
          <Text style={[styles.cardTitle, { color: colors.text }]}>{agent?.shop_name || 'حساب وكيل'}</Text>
        </View>
        <Text style={[styles.meta, { color: colors.subtext }]}>
          {agent?.region || 'المنطقة غير محددة'} · الحالة: {agent?.status || 'غير معروف'}
        </Text>
      </View>

      <View style={styles.grid}>
        <View style={[styles.stat, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <Wallet color={colors.accent} size={21} />
          <Text style={[styles.statValue, { color: colors.text }]}>
            {balance == null ? '—' : formatCurrency(balance)}
          </Text>
          <Text style={[styles.meta, { color: colors.subtext }]}>رصيد الوكيل</Text>
        </View>
        <View style={[styles.stat, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <Users color={colors.primary} size={21} />
          <Text style={[styles.statValue, { color: colors.text }]}>{agent?.operation_limit ?? '—'}</Text>
          <Text style={[styles.meta, { color: colors.subtext }]}>حد العملية</Text>
        </View>
        <View style={[styles.stat, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <ShieldCheck color={colors.success} size={21} />
          <Text style={[styles.statValue, { color: colors.text }]}>{agent?.commission_rate ?? '—'}%</Text>
          <Text style={[styles.meta, { color: colors.subtext }]}>العمولة</Text>
        </View>
      </View>

      {/* شحن فني */}
      <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>شحن محفظة فني</Text>
        <Text style={[styles.meta, { color: colors.subtext, marginBottom: 10 }]}>
          ابحث برقم هاتف الفني ثم أدخل المبلغ ورمز التأكيد إن وُجد
        </Text>
        <Text style={[styles.label, { color: colors.subtext }]}>رقم هاتف الفني</Text>
        <View style={styles.row}>
          <TextInput
                underlineColorAndroid="transparent"
            style={[styles.input, { flex: 1, backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]}
            value={phoneQuery}
            onChangeText={setPhoneQuery}
            placeholder="091xxxxxxx"
            placeholderTextColor={colors.subtext}
            keyboardType="phone-pad"
          />
          <AppButton
            style={[styles.searchBtn, { backgroundColor: colors.primary }]}
            onPress={searchTechnician}
            disabled={searching}
          >
            {searching ? <ActivityIndicator color="#fff" /> : <Search color="#fff" size={18} />}
          </AppButton>
        </View>

        {foundTech && (
          <View style={[styles.techCard, { backgroundColor: colors.primaryLight, borderColor: colors.primary }]}>
            <Text style={[styles.techName, { color: colors.text }]}>{foundTech.full_name}</Text>
            <Text style={[styles.meta, { color: colors.subtext }]}>
              {foundTech.phone || '—'} · {foundTech.specialty || 'تخصص غير محدد'}
            </Text>
          </View>
        )}

        <Text style={[styles.label, { color: colors.subtext }]}>المبلغ (د.ل)</Text>
        <TextInput
                underlineColorAndroid="transparent"
          style={[styles.input, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]}
          value={amount}
          onChangeText={setAmount}
          placeholder="0.00"
          placeholderTextColor={colors.subtext}
          keyboardType="numeric"
        />

        <Text style={[styles.label, { color: colors.subtext }]}>رمز تأكيد من الفني (اختياري)</Text>
        <TextInput
                underlineColorAndroid="transparent"
          style={[styles.input, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]}
          value={confirmCode}
          onChangeText={setConfirmCode}
          placeholder="رمز يظهر عند الفني"
          placeholderTextColor={colors.subtext}
        />

        <AppButton
          style={[styles.submitBtn, { backgroundColor: colors.primary }, submitting && { opacity: 0.6 }]}
          onPress={submitTopUp}
          disabled={submitting || !foundTech}
        >
          <Send color="#fff" size={18} />
          <Text style={styles.submitText}>{submitting ? 'جاري التنفيذ...' : 'تأكيد الشحن'}</Text>
        </AppButton>
      </View>

      {/* سجل العمليات */}
      <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <View style={styles.cardHeader}>
          <History color={colors.primary} size={20} />
          <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 0 }]}>آخر العمليات</Text>
        </View>
        {ops.length === 0 ? (
          <Text style={[styles.meta, { color: colors.subtext, marginTop: 8 }]}>لا توجد عمليات بعد</Text>
        ) : (
          ops.map((op) => (
            <View key={op.id} style={[styles.opRow, { borderBottomColor: colors.border }]}>
              <Text style={[styles.opAmount, { color: colors.text }]}>{formatCurrency(op.amount)}</Text>
              <Text style={[styles.meta, { color: colors.subtext }]}>
                {new Date(op.created_at).toLocaleString('ar-LY')}
                {op.note ? ` · ${op.note}` : ''}
              </Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingTop: 28, gap: 14, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  kicker: { fontFamily: 'Cairo-Bold', fontSize: 14 },
  title: { fontFamily: 'Cairo-Bold', fontSize: 26 },
  subtitle: { fontFamily: 'Cairo-Regular', fontSize: 14, lineHeight: 22 },
  card: { borderWidth: 1, borderRadius: 18, padding: 18, gap: 7 },
  cardHeader: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  cardTitle: { fontFamily: 'Cairo-Bold', fontSize: 18 },
  sectionTitle: { fontFamily: 'Cairo-Bold', fontSize: 16, marginBottom: 4, textAlign: 'right' },
  meta: { fontFamily: 'Cairo-Regular', fontSize: 12, textAlign: 'right' },
  grid: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, borderWidth: 1, borderRadius: 16, padding: 13, gap: 5, alignItems: 'center' },
  statValue: { fontFamily: 'Cairo-Bold', fontSize: 16 },
  label: { fontFamily: 'Cairo-Medium', fontSize: 13, textAlign: 'right', marginTop: 8, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontFamily: 'Cairo-Regular',
    fontSize: 15,
    textAlign: 'right',
  },
  row: { flexDirection: 'row-reverse', gap: 8, alignItems: 'center' },
  searchBtn: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  techCard: { borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 10 },
  techName: { fontFamily: 'Cairo-Bold', fontSize: 15, textAlign: 'right' },
  submitBtn: {
    marginTop: 14,
    borderRadius: 14,
    paddingVertical: 14,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitText: { color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 15 },
  opRow: { paddingVertical: 10, borderBottomWidth: 1 },
  opAmount: { fontFamily: 'Cairo-Bold', fontSize: 15, textAlign: 'right' },
});
