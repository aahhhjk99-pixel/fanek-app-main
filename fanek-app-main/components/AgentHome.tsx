import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Wallet,
  Users,
  ShieldCheck,
  Store,
  Search,
  Send,
  History,
  Wrench,
  UserRound,
} from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';
import { Radius, Space, Typography } from '@/lib/design-system';

type AgentSummary = {
  shop_name: string;
  region: string;
  status: string;
  commission_rate: number;
  daily_limit: number;
  operation_limit: number;
};

type Technician = {
  id: string;
  full_name: string | null;
  phone: string | null;
  employee_code: string | null;
};

type Customer = {
  id: string;
  full_name: string | null;
  phone: string | null;
};

type AgentOperation = {
  id: string;
  amount: number;
  status: string;
  created_at: string;
  technician_id: string | null;
  customer_id: string | null;
  note: string | null;
};

type TargetMode = 'technician' | 'customer';

function createRequestId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

export default function AgentHome() {
  const { profile } = useAuth();
  const { colors } = useTheme();

  const [agent, setAgent] = useState<AgentSummary | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [operations, setOperations] = useState<AgentOperation[]>([]);
  const [mode, setMode] = useState<TargetMode>('technician');

  // Technician recharge state
  const [techQuery, setTechQuery] = useState('');
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [techAmounts, setTechAmounts] = useState<Record<string, string>>({});
  const [techCodes, setTechCodes] = useState<Record<string, string>>({});
  const [techLoading, setTechLoading] = useState(false);
  const [techSubmittingId, setTechSubmittingId] = useState<string | null>(null);
  const techRequestIds = useRef<Record<string, string>>({});

  // Customer recharge state (same shape)
  const [customerQuery, setCustomerQuery] = useState('');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerAmounts, setCustomerAmounts] = useState<Record<string, string>>({});
  const [customerLoading, setCustomerLoading] = useState(false);
  const [customerSubmittingId, setCustomerSubmittingId] = useState<string | null>(null);
  const customerRequestIds = useRef<Record<string, { amount: number; id: string }>>({});

  const load = useCallback(async () => {
    if (!profile?.id) return;
    const [{ data: agentData }, { data: walletData }, { data: operationData }] = await Promise.all([
      supabase
        .from('agents')
        .select('shop_name, region, status, commission_rate, daily_limit, operation_limit')
        .eq('id', profile.id)
        .maybeSingle(),
      supabase.from('agent_wallets').select('balance').eq('agent_id', profile.id).maybeSingle(),
      supabase
        .from('agent_operations')
        .select('id, amount, status, created_at, technician_id, customer_id, note')
        .eq('agent_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);
    setAgent((agentData as AgentSummary) || null);
    setBalance(walletData?.balance != null ? Number(walletData.balance) : null);
    setOperations((operationData as AgentOperation[]) || []);
  }, [profile?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const todayOperations = operations.filter(
    (operation) => new Date(operation.created_at).toDateString() === new Date().toDateString()
  );
  const todayTotal = todayOperations.reduce((total, operation) => total + Number(operation.amount || 0), 0);

  const searchTechnicians = async () => {
    const term = techQuery.trim().replace(/[,%]/g, '');
    if (term.length < 2) {
      setTechnicians([]);
      return;
    }
    setTechLoading(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, phone, employee_code')
        .eq('role', 'technician')
        .or(`full_name.ilike.%${term}%,phone.ilike.%${term}%,employee_code.ilike.%${term}%`)
        .limit(20);
      if (error) throw error;
      setTechnicians((data || []) as Technician[]);
      if (!data?.length) Alert.alert('لا نتائج', 'لم يتم العثور على فني بهذا البحث.');
    } catch (e: any) {
      Alert.alert('تعذر البحث', e.message || 'حاول مرة أخرى');
    } finally {
      setTechLoading(false);
    }
  };

  const searchCustomers = async () => {
    const term = customerQuery.trim();
    if (term.length < 2) {
      setCustomers([]);
      return;
    }
    setCustomerLoading(true);
    try {
      const { data, error } = await supabase.rpc('find_customers_for_agent', { p_query: term });
      if (error) throw error;
      setCustomers((data || []) as Customer[]);
      if (!data?.length) Alert.alert('لا نتائج', 'لم يتم العثور على زبون بهذا البحث.');
    } catch (e: any) {
      Alert.alert('تعذر البحث', e.message || 'حاول مرة أخرى');
    } finally {
      setCustomerLoading(false);
    }
  };

  const rechargeTechnician = async (technician: Technician) => {
    const amount = Number(techAmounts[technician.id]);
    if (!Number.isFinite(amount) || amount <= 0) {
      return Alert.alert('قيمة غير صحيحة', 'أدخل مبلغًا موجبًا.');
    }
    if (balance != null && amount > balance) {
      return Alert.alert('الرصيد غير كافٍ', 'لا يمكن شحن الفني بأكثر من رصيد الوكيل.');
    }

    const confirmCode = (techCodes[technician.id] || '').trim();
    // إن وُجد رمز تأكيد من الفني نفضّل المسار الذي يدعمه
    setTechSubmittingId(technician.id);
    try {
      if (confirmCode) {
        const { data, error } = await supabase.rpc('agent_topup_technician', {
          p_agent_id: profile?.id,
          p_technician_id: technician.id,
          p_amount: amount,
          p_confirm_code: confirmCode,
        });
        if (error) throw error;
        // بعض النسخ تُرجع jsonb والبعض void
        if (data && typeof data === 'object' && (data as any).success === false) {
          throw new Error((data as any).error || 'تعذر شحن الفني');
        }
      } else {
        const requestKey = techRequestIds.current[technician.id] || createRequestId();
        techRequestIds.current[technician.id] = requestKey;
        const { data, error } = await supabase.rpc('agent_recharge_technician', {
          p_technician_id: technician.id,
          p_amount: amount,
          p_request_id: requestKey,
          p_note: `شحن للفني ${technician.full_name || technician.employee_code || technician.phone || technician.id}`,
        });
        if (error) throw error;
        if (data && typeof data === 'object' && (data as any).success === false) {
          throw new Error((data as any).error || 'تعذر شحن الفني');
        }
        delete techRequestIds.current[technician.id];
      }

      setTechAmounts((current) => ({ ...current, [technician.id]: '' }));
      setTechCodes((current) => ({ ...current, [technician.id]: '' }));
      await load();
      Alert.alert('تم الشحن', `تم شحن محفظة ${technician.full_name || 'الفني'} بمبلغ ${amount.toFixed(2)} د.ل`);
    } catch (e: any) {
      Alert.alert('تعذر تنفيذ الشحن', e.message || 'تحقق من الرصيد أو رمز التأكيد وحاول مجدداً.');
    } finally {
      setTechSubmittingId(null);
    }
  };

  const rechargeCustomer = async (customer: Customer) => {
    const amount = Number(customerAmounts[customer.id]);
    if (!Number.isFinite(amount) || amount <= 0) {
      return Alert.alert('قيمة غير صحيحة', 'أدخل مبلغًا موجبًا.');
    }
    if (balance != null && amount > balance) {
      return Alert.alert('الرصيد غير كافٍ', 'لا يمكن شحن الزبون بأكثر من رصيد الوكيل.');
    }

    setCustomerSubmittingId(customer.id);
    try {
      const previous = customerRequestIds.current[customer.id];
      const requestId =
        previous && previous.amount === amount ? previous.id : createRequestId();
      customerRequestIds.current[customer.id] = { amount, id: requestId };

      const { data, error } = await supabase.rpc('agent_topup_customer', {
        p_customer_id: customer.id,
        p_amount: amount,
        p_request_id: requestId,
      });
      if (error) throw error;
      if (data && typeof data === 'object' && (data as any).success === false) {
        throw new Error((data as any).error || 'تعذر شحن الزبون');
      }

      setCustomerAmounts((current) => ({ ...current, [customer.id]: '' }));
      delete customerRequestIds.current[customer.id];
      await load();
      Alert.alert('تم الشحن', `تم شحن محفظة ${customer.full_name || 'الزبون'} بمبلغ ${amount.toFixed(2)} د.ل`);
    } catch (e: any) {
      Alert.alert('تعذر تنفيذ الشحن', e.message || 'تحقق من الرصيد وحاول مجدداً.');
    } finally {
      setCustomerSubmittingId(null);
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
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
    >
      <Text style={[styles.kicker, { color: colors.primary }]}>لوحة الوكيل</Text>
      <Text style={[styles.title, { color: colors.text }]}>مرحبًا {profile.full_name || 'وكيل FANEK'}</Text>
      <Text style={[styles.subtitle, { color: colors.subtext }]}>
        شحن محافظ الفنيين والزبائن بنفس الآلية الآمنة
      </Text>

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
            {balance == null ? '—' : balance.toFixed(2)}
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

      <View style={[styles.activityCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <View style={styles.activityHeader}>
          <View style={styles.cardHeader}>
            <History color={colors.primary} size={20} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>نشاط اليوم</Text>
          </View>
          <Text style={[styles.activityTotal, { color: colors.primary }]}>{todayTotal.toFixed(2)} د.ل</Text>
        </View>
        {todayOperations.length === 0 ? (
          <Text style={[styles.meta, { color: colors.subtext }]}>لا توجد عمليات اليوم</Text>
        ) : (
          todayOperations.slice(0, 5).map((op) => (
            <View key={op.id} style={[styles.operationRow, { borderTopColor: colors.border }]}>
              <Text style={[styles.operationText, { color: colors.text }]} numberOfLines={1}>
                {op.note || (op.technician_id ? 'شحن فني' : 'شحن زبون')}
              </Text>
              <Text style={[styles.operationAmount, { color: colors.success }]}>
                +{Number(op.amount).toFixed(2)}
              </Text>
            </View>
          ))
        )}
      </View>

      {/* تبديل شحن فني / زبون */}
      <View style={[styles.modeRow, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <AppButton
          variant={mode === 'technician' ? 'primary' : 'ghost'}
          style={[styles.modeBtn, mode === 'technician' && { backgroundColor: colors.primary }]}
          onPress={() => setMode('technician')}
        >
          <Wrench color={mode === 'technician' ? '#fff' : colors.text} size={16} />
          <Text style={{ color: mode === 'technician' ? '#fff' : colors.text, fontFamily: Typography.fontFamily.bold, marginRight: 6 }}>
            شحن فني
          </Text>
        </AppButton>
        <AppButton
          variant={mode === 'customer' ? 'primary' : 'ghost'}
          style={[styles.modeBtn, mode === 'customer' && { backgroundColor: colors.primary }]}
          onPress={() => setMode('customer')}
        >
          <UserRound color={mode === 'customer' ? '#fff' : colors.text} size={16} />
          <Text style={{ color: mode === 'customer' ? '#fff' : colors.text, fontFamily: Typography.fontFamily.bold, marginRight: 6 }}>
            شحن زبون
          </Text>
        </AppButton>
      </View>

      {mode === 'technician' ? (
        <View style={[styles.rechargeCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>شحن محفظة فني</Text>
          <Text style={[styles.meta, { color: colors.subtext, marginBottom: 4 }]}>
            ابحث برقم الهاتف أو الاسم أو كود الموظف، ثم أدخل المبلغ ورمز التأكيد إن وُجد
          </Text>
          <View style={[styles.search, { borderColor: colors.inputBorder }]}>
            <Search color={colors.subtext} size={18} />
            <TextInput
              value={techQuery}
              onChangeText={setTechQuery}
              placeholder="هاتف / اسم / كود الفني"
              placeholderTextColor={colors.subtext}
              style={[styles.searchInput, { color: colors.text }]}
              textAlign="right"
              onSubmitEditing={searchTechnicians}
              returnKeyType="search"
            />
            <AppButton onPress={searchTechnicians} loading={techLoading} style={styles.searchAction}>
              <Text style={[styles.searchButton, { color: colors.primary }]}>بحث</Text>
            </AppButton>
          </View>

          {technicians.map((technician) => (
            <View key={technician.id} style={[styles.targetCard, { borderTopColor: colors.border }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.name, { color: colors.text }]}>{technician.full_name || 'فني'}</Text>
                <Text style={[styles.meta, { color: colors.subtext }]}>
                  الهاتف: {technician.phone || '—'} · الكود: {technician.employee_code || '—'}
                </Text>
              </View>
              <View style={styles.inputsRow}>
                <TextInput
                  value={techAmounts[technician.id] || ''}
                  onChangeText={(v) => setTechAmounts((current) => ({ ...current, [technician.id]: v }))}
                  keyboardType="decimal-pad"
                  placeholder="المبلغ"
                  placeholderTextColor={colors.subtext}
                  style={[styles.amount, { color: colors.text, borderColor: colors.inputBorder }]}
                />
                <TextInput
                  value={techCodes[technician.id] || ''}
                  onChangeText={(v) => setTechCodes((current) => ({ ...current, [technician.id]: v }))}
                  keyboardType="number-pad"
                  placeholder="رمز التأكيد"
                  placeholderTextColor={colors.subtext}
                  style={[styles.codeInput, { color: colors.text, borderColor: colors.inputBorder }]}
                  maxLength={6}
                />
                <AppButton
                  style={[styles.send, { backgroundColor: colors.primary }]}
                  onPress={() => rechargeTechnician(technician)}
                  loading={techSubmittingId === technician.id}
                  disabled={techSubmittingId === technician.id}
                >
                  <Send color="#fff" size={16} />
                </AppButton>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View style={[styles.rechargeCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>شحن محفظة زبون</Text>
          <Text style={[styles.meta, { color: colors.subtext, marginBottom: 4 }]}>
            ابحث برقم الهاتف أو الاسم، تأكد من هوية الزبون، ثم أدخل المبلغ
          </Text>
          <View style={[styles.search, { borderColor: colors.inputBorder }]}>
            <Search color={colors.subtext} size={18} />
            <TextInput
              value={customerQuery}
              onChangeText={setCustomerQuery}
              placeholder="هاتف / اسم الزبون"
              placeholderTextColor={colors.subtext}
              style={[styles.searchInput, { color: colors.text }]}
              textAlign="right"
              onSubmitEditing={searchCustomers}
              returnKeyType="search"
            />
            <AppButton onPress={searchCustomers} loading={customerLoading} style={styles.searchAction}>
              <Text style={[styles.searchButton, { color: colors.primary }]}>بحث</Text>
            </AppButton>
          </View>

          {customers.map((customer) => (
            <View key={customer.id} style={[styles.targetCard, { borderTopColor: colors.border }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.name, { color: colors.text }]}>{customer.full_name || 'زبون'}</Text>
                <Text style={[styles.meta, { color: colors.subtext }]}>الهاتف: {customer.phone || '—'}</Text>
              </View>
              <View style={styles.inputsRow}>
                <TextInput
                  value={customerAmounts[customer.id] || ''}
                  onChangeText={(v) => setCustomerAmounts((current) => ({ ...current, [customer.id]: v }))}
                  keyboardType="decimal-pad"
                  placeholder="المبلغ"
                  placeholderTextColor={colors.subtext}
                  style={[styles.amount, { color: colors.text, borderColor: colors.inputBorder }]}
                />
                <AppButton
                  style={[styles.send, { backgroundColor: colors.primary }]}
                  onPress={() => rechargeCustomer(customer)}
                  loading={customerSubmittingId === customer.id}
                  disabled={customerSubmittingId === customer.id}
                >
                  <Send color="#fff" size={16} />
                </AppButton>
              </View>
            </View>
          ))}
        </View>
      )}

      <View style={[styles.notice, { backgroundColor: colors.primaryLight, borderColor: colors.primary }]}>
        <Text style={[styles.noticeText, { color: colors.text }]}>
          شحن الفني والزبون مفعّلان معاً. عمليات الشحن ذرّية ومحمية عبر دوال الخادم مع منع التكرار.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingTop: 28, gap: 14, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  kicker: { fontFamily: Typography.fontFamily.bold, fontSize: 14 },
  title: { fontFamily: Typography.fontFamily.bold, fontSize: 26 },
  subtitle: { fontFamily: Typography.fontFamily.regular, fontSize: 14, lineHeight: 22 },
  card: { borderWidth: 1, borderRadius: Radius.xl, padding: 18, gap: 7 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontFamily: Typography.fontFamily.bold, fontSize: 18 },
  meta: { fontFamily: Typography.fontFamily.regular, fontSize: 12 },
  grid: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, borderWidth: 1, borderRadius: Radius.lg, padding: 13, gap: 5 },
  statValue: { fontFamily: Typography.fontFamily.bold, fontSize: 17 },
  notice: { borderWidth: 1, borderRadius: Radius.md, padding: 14 },
  noticeText: { fontFamily: Typography.fontFamily.regular, fontSize: 13, lineHeight: 22 },
  activityCard: { borderWidth: 1, borderRadius: Radius.lg, padding: 15, gap: 8 },
  activityHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  activityTotal: { fontFamily: Typography.fontFamily.bold, fontSize: 17 },
  operationRow: { borderTopWidth: 1, paddingTop: 9, flexDirection: 'row', alignItems: 'center', gap: 7 },
  operationText: { fontFamily: Typography.fontFamily.semiBold, fontSize: 13, flex: 1, textAlign: 'right' },
  operationAmount: { fontFamily: Typography.fontFamily.bold, fontSize: 13 },
  modeRow: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: 6,
    gap: 6,
  },
  modeBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: Radius.md,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  rechargeCard: { borderWidth: 1, borderRadius: Radius.lg, padding: 15, gap: 10 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 9,
  },
  searchInput: { flex: 1, paddingVertical: 10, textAlign: 'right', fontFamily: Typography.fontFamily.regular },
  searchAction: { paddingHorizontal: 8, minHeight: 40 },
  searchButton: { fontFamily: Typography.fontFamily.bold, padding: 5 },
  targetCard: { borderTopWidth: 1, paddingTop: 12, gap: 10 },
  name: { fontFamily: Typography.fontFamily.bold, fontSize: 14, textAlign: 'right' },
  inputsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  amount: {
    width: 80,
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    textAlign: 'center',
    fontFamily: Typography.fontFamily.medium,
  },
  codeInput: {
    width: 96,
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    textAlign: 'center',
    fontFamily: Typography.fontFamily.medium,
  },
  send: { padding: 12, borderRadius: 8, minWidth: 44, minHeight: 44 },
});
