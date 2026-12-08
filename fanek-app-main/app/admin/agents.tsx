import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { AppButton } from '@/components/AppButton';
import { router } from 'expo-router';
import {
  ChevronLeft,
  Store,
  Plus,
  Wallet,
  Ban,
  CheckCircle,
  Search,
} from 'lucide-react-native';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';
import { formatCurrency } from '@/lib/format';
import { normalizeLibyaPhone, isValidLibyaPhone, getAuthEmailForPhone } from '@/lib/phone';

type AgentRow = {
  id: string;
  shop_name: string;
  region: string | null;
  status: string;
  commission_rate: number;
  daily_limit: number;
  operation_limit: number;
  created_at?: string;
  full_name?: string;
  phone?: string | null;
  balance?: number;
};

export default function AdminAgentsScreen() {
  const { colors } = useTheme();
  const [agents, setAgents] = useState<AgentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fundingId, setFundingId] = useState<string | null>(null);

  // نموذج إنشاء وكيل
  const [showForm, setShowForm] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [shopName, setShopName] = useState('');
  const [region, setRegion] = useState('طرابلس');
  const [commissionRate, setCommissionRate] = useState('0');
  const [dailyLimit, setDailyLimit] = useState('5000');
  const [operationLimit, setOperationLimit] = useState('500');
  const [initialBalance, setInitialBalance] = useState('0');

  const [fundAmount, setFundAmount] = useState('');
  const [fundAgentId, setFundAgentId] = useState<string | null>(null);

  const alertMsg = (title: string, msg: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.alert(`${title}\n${msg}`);
    else Alert.alert(title, msg);
  };

  const load = useCallback(async () => {
    try {
      const { data: agentRows, error } = await supabase
        .from('agents')
        .select('id, shop_name, region, status, commission_rate, daily_limit, operation_limit, created_at')
        .order('created_at', { ascending: false });
      if (error) throw error;

      const ids = (agentRows || []).map((a) => a.id);
      let profiles: Record<string, { full_name: string; phone: string | null }> = {};
      let balances: Record<string, number> = {};

      if (ids.length) {
        const [{ data: profs }, { data: wallets }] = await Promise.all([
          supabase.from('profiles').select('id, full_name, phone').in('id', ids),
          supabase.from('agent_wallets').select('agent_id, balance').in('agent_id', ids),
        ]);
        (profs || []).forEach((p) => {
          profiles[p.id] = { full_name: p.full_name, phone: p.phone };
        });
        (wallets || []).forEach((w) => {
          balances[w.agent_id] = Number(w.balance) || 0;
        });
      }

      setAgents(
        (agentRows || []).map((a) => ({
          ...a,
          full_name: profiles[a.id]?.full_name,
          phone: profiles[a.id]?.phone,
          balance: balances[a.id] ?? 0,
        }))
      );
    } catch (e: any) {
      console.error(e);
      alertMsg('خطأ', e.message || 'فشل تحميل الوكلاء');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const createAgent = async () => {
    if (!fullName.trim() || !phone.trim() || !password.trim() || !shopName.trim()) {
      alertMsg('تنبيه', 'أكمل الاسم والهاتف وكلمة المرور واسم المحل');
      return;
    }
    if (!isValidLibyaPhone(phone)) {
      alertMsg('تنبيه', 'رقم هاتف ليبي غير صالح');
      return;
    }
    if (password.length < 6) {
      alertMsg('تنبيه', 'كلمة المرور 6 أحرف على الأقل');
      return;
    }

    setSaving(true);
    try {
      const normalized = normalizeLibyaPhone(phone);
      const email = getAuthEmailForPhone(normalized);

      // يُفضّل RPC من السيرفر بصلاحية service role؛ هنا نحاول create_agent ثم مساراً بديلاً
      const { data: rpcData, error: rpcErr } = await supabase.rpc('admin_create_agent', {
        p_full_name: fullName.trim(),
        p_phone: normalized,
        p_password: password,
        p_shop_name: shopName.trim(),
        p_region: region.trim() || 'طرابلس',
        p_commission_rate: parseFloat(commissionRate) || 0,
        p_daily_limit: parseFloat(dailyLimit) || 5000,
        p_operation_limit: parseFloat(operationLimit) || 500,
        p_initial_balance: parseFloat(initialBalance) || 0,
      });

      if (rpcErr || (rpcData && (rpcData as any).success === false)) {
        // مسار يدوي: تسجيل auth + بروفايل + agents (يتطلب صلاحيات أدمن على الجداول)
        const { data: authData, error: authErr } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { role: 'agent', full_name: fullName.trim() } },
        });
        if (authErr || !authData.user) {
          throw new Error(rpcErr?.message || authErr?.message || (rpcData as any)?.message || 'فشل إنشاء الحساب');
        }
        const uid = authData.user.id;
        await supabase.from('profiles').upsert({
          id: uid,
          full_name: fullName.trim(),
          phone: normalized,
          role: 'agent',
          verification_status: 'approved',
          account_status: 'active',
        });
        await supabase.from('agents').upsert({
          id: uid,
          shop_name: shopName.trim(),
          region: region.trim() || 'طرابلس',
          status: 'active',
          commission_rate: parseFloat(commissionRate) || 0,
          daily_limit: parseFloat(dailyLimit) || 5000,
          operation_limit: parseFloat(operationLimit) || 500,
        });
        await supabase.from('agent_wallets').upsert({
          agent_id: uid,
          balance: parseFloat(initialBalance) || 0,
        });
      }

      alertMsg('تم', 'تم إنشاء الوكيل. يسجّل دخوله برقم الهاتف وكلمة المرور.');
      setShowForm(false);
      setFullName('');
      setPhone('');
      setPassword('');
      setShopName('');
      setInitialBalance('0');
      await load();
    } catch (e: any) {
      alertMsg('خطأ', e.message || 'فشل إنشاء الوكيل');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (agent: AgentRow) => {
    const next = agent.status === 'active' ? 'suspended' : 'active';
    const { error } = await supabase.from('agents').update({ status: next }).eq('id', agent.id);
    if (error) alertMsg('خطأ', error.message);
    else await load();
  };

  const fundAgent = async () => {
    if (!fundAgentId) return;
    const amount = parseFloat(fundAmount);
    if (!Number.isFinite(amount) || amount === 0) {
      alertMsg('تنبيه', 'أدخل مبلغاً صالحاً (موجب للإضافة)');
      return;
    }
    setFundingId(fundAgentId);
    try {
      const { data, error } = await supabase.rpc('admin_fund_agent', {
        p_agent_id: fundAgentId,
        p_amount: amount,
      });
      if (error || (data && (data as any).success === false)) {
        // مسار بديل
        const { data: w } = await supabase
          .from('agent_wallets')
          .select('balance')
          .eq('agent_id', fundAgentId)
          .maybeSingle();
        const bal = Number(w?.balance || 0) + amount;
        const { error: upErr } = await supabase.from('agent_wallets').upsert({
          agent_id: fundAgentId,
          balance: bal,
          updated_at: new Date().toISOString(),
        });
        if (upErr) throw new Error(error?.message || upErr.message || (data as any)?.message);
      }
      alertMsg('تم', amount > 0 ? 'تمت إضافة الرصيد' : 'تم خصم الرصيد');
      setFundAgentId(null);
      setFundAmount('');
      await load();
    } catch (e: any) {
      alertMsg('خطأ', e.message || 'فشل تمويل المحفظة');
    } finally {
      setFundingId(null);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.headerTitle, { color: colors.text }]}>إدارة الوكلاء</Text>
        <AppButton onPress={() => setShowForm((v) => !v)}>
          <Plus color={colors.primary} size={22} />
        </AppButton>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.primary} />
        }
      >
        {showForm && (
          <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>إنشاء وكيل جديد</Text>
            <Text style={[styles.hint, { color: colors.subtext }]}>
              الوكيل يسجّل دخولاً فقط (بدون تسجيل عام) برقم الهاتف وكلمة المرور التي تضعها هنا.
            </Text>
            {[
              { label: 'الاسم الكامل', value: fullName, set: setFullName, ph: 'اسم الوكيل' },
              { label: 'رقم الهاتف', value: phone, set: setPhone, ph: '091xxxxxxx', kb: 'phone-pad' as const },
              { label: 'كلمة المرور', value: password, set: setPassword, ph: '******', secure: true },
              { label: 'اسم المحل / الوكالة', value: shopName, set: setShopName, ph: 'وكالة باب البحر' },
              { label: 'المنطقة', value: region, set: setRegion, ph: 'طرابلس' },
              { label: 'عمولة الوكيل %', value: commissionRate, set: setCommissionRate, ph: '0', kb: 'numeric' as const },
              { label: 'الحد اليومي (د.ل)', value: dailyLimit, set: setDailyLimit, ph: '5000', kb: 'numeric' as const },
              { label: 'حد العملية الواحدة', value: operationLimit, set: setOperationLimit, ph: '500', kb: 'numeric' as const },
              { label: 'رصيد ابتدائي', value: initialBalance, set: setInitialBalance, ph: '0', kb: 'numeric' as const },
            ].map((f) => (
              <View key={f.label} style={{ marginBottom: 10 }}>
                <Text style={[styles.label, { color: colors.subtext }]}>{f.label}</Text>
                <TextInput
                underlineColorAndroid="transparent"
                  style={[styles.input, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]}
                  value={f.value}
                  onChangeText={f.set}
                  placeholder={f.ph}
                  placeholderTextColor={colors.subtext}
                  keyboardType={(f as any).kb || 'default'}
                  secureTextEntry={!!(f as any).secure}
                />
              </View>
            ))}
            <AppButton
              style={[styles.primaryBtn, { backgroundColor: colors.primary }, saving && { opacity: 0.6 }]}
              onPress={createAgent}
              disabled={saving}
            >
              <Text style={styles.primaryBtnText}>{saving ? 'جاري الإنشاء...' : 'إنشاء الوكيل'}</Text>
            </AppButton>
          </View>
        )}

        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : agents.length === 0 ? (
          <Text style={[styles.empty, { color: colors.subtext }]}>لا يوجد وكلاء بعد — أنشئ أول وكيل من الزر +</Text>
        ) : (
          agents.map((agent) => (
            <View key={agent.id} style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <View style={styles.row}>
                    <Store color={colors.primary} size={18} />
                    <Text style={[styles.cardTitle, { color: colors.text, marginBottom: 0 }]}>{agent.shop_name}</Text>
                  </View>
                  <Text style={[styles.meta, { color: colors.subtext }]}>
                    {agent.full_name || '—'} · {agent.phone || '—'}
                  </Text>
                  <Text style={[styles.meta, { color: colors.subtext }]}>
                    {agent.region || '—'} · الحالة: {agent.status === 'active' ? 'نشط' : agent.status}
                  </Text>
                </View>
                <View style={[styles.badge, { backgroundColor: agent.status === 'active' ? colors.success + '22' : colors.error + '22' }]}>
                  <Text style={{ color: agent.status === 'active' ? colors.success : colors.error, fontFamily: 'Cairo-Bold', fontSize: 11 }}>
                    {agent.status === 'active' ? 'نشط' : 'موقوف'}
                  </Text>
                </View>
              </View>

              <View style={styles.statsRow}>
                <View style={styles.stat}>
                  <Wallet color={colors.accent} size={16} />
                  <Text style={[styles.statVal, { color: colors.text }]}>{formatCurrency(agent.balance || 0)}</Text>
                  <Text style={[styles.meta, { color: colors.subtext }]}>الرصيد</Text>
                </View>
                <View style={styles.stat}>
                  <Text style={[styles.statVal, { color: colors.text }]}>{agent.operation_limit}</Text>
                  <Text style={[styles.meta, { color: colors.subtext }]}>حد العملية</Text>
                </View>
                <View style={styles.stat}>
                  <Text style={[styles.statVal, { color: colors.text }]}>{agent.daily_limit}</Text>
                  <Text style={[styles.meta, { color: colors.subtext }]}>حد يومي</Text>
                </View>
              </View>

              {fundAgentId === agent.id ? (
                <View style={{ marginTop: 10, gap: 8 }}>
                  <TextInput
                underlineColorAndroid="transparent"
                    style={[styles.input, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]}
                    value={fundAmount}
                    onChangeText={setFundAmount}
                    placeholder="مبلغ (+ إضافة / - خصم)"
                    placeholderTextColor={colors.subtext}
                    keyboardType="numeric"
                  />
                  <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
                    <AppButton
                      style={[styles.smallBtn, { backgroundColor: colors.primary, flex: 1 }]}
                      onPress={fundAgent}
                      disabled={fundingId === agent.id}
                    >
                      <Text style={styles.primaryBtnText}>{fundingId === agent.id ? '...' : 'تأكيد'}</Text>
                    </AppButton>
                    <AppButton
                      style={[styles.smallBtn, { backgroundColor: colors.border, flex: 1 }]}
                      onPress={() => { setFundAgentId(null); setFundAmount(''); }}
                    >
                      <Text style={{ color: colors.text, fontFamily: 'Cairo-Bold' }}>إلغاء</Text>
                    </AppButton>
                  </View>
                </View>
              ) : (
                <View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 12 }}>
                  <AppButton
                    style={[styles.smallBtn, { backgroundColor: colors.primaryLight, flex: 1 }]}
                    onPress={() => setFundAgentId(agent.id)}
                  >
                    <Wallet color={colors.primary} size={16} />
                    <Text style={{ color: colors.primary, fontFamily: 'Cairo-Bold', marginRight: 6 }}>تمويل</Text>
                  </AppButton>
                  <AppButton
                    style={[styles.smallBtn, { backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border, flex: 1 }]}
                    onPress={() => toggleStatus(agent)}
                  >
                    {agent.status === 'active' ? <Ban color={colors.error} size={16} /> : <CheckCircle color={colors.success} size={16} />}
                    <Text style={{ color: colors.text, fontFamily: 'Cairo-Bold', marginRight: 6 }}>
                      {agent.status === 'active' ? 'إيقاف' : 'تفعيل'}
                    </Text>
                  </AppButton>
                </View>
              )}
            </View>
          ))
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
  backBtn: { padding: 4 },
  headerTitle: { fontFamily: 'Cairo-Bold', fontSize: 18 },
  body: { padding: 16, paddingBottom: 40, gap: 12 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16 },
  cardTitle: { fontFamily: 'Cairo-Bold', fontSize: 16, marginBottom: 6, textAlign: 'right' },
  hint: { fontFamily: 'Cairo-Regular', fontSize: 12, lineHeight: 20, textAlign: 'right', marginBottom: 12 },
  label: { fontFamily: 'Cairo-Medium', fontSize: 13, textAlign: 'right', marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: 'Cairo-Regular',
    fontSize: 14,
    textAlign: 'right',
  },
  primaryBtn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 8 },
  primaryBtnText: { color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 14 },
  empty: { textAlign: 'center', marginTop: 40, fontFamily: 'Cairo-Regular' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  rowBetween: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-start' },
  meta: { fontFamily: 'Cairo-Regular', fontSize: 12, textAlign: 'right', marginTop: 2 },
  badge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  statsRow: { flexDirection: 'row', marginTop: 12, gap: 8 },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statVal: { fontFamily: 'Cairo-Bold', fontSize: 14 },
  smallBtn: {
    borderRadius: 12,
    paddingVertical: 10,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
