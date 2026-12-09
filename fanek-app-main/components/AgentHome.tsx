import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Wallet, Users, ShieldCheck, Store, Search, Send, History, ArrowUpRight } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';

type AgentSummary = { shop_name: string; region: string; status: string; commission_rate: number; daily_limit: number; operation_limit: number };
type Technician = { id: string; full_name: string | null; phone: string | null; employee_code: string | null };
type Customer = { id: string; full_name: string | null; phone: string | null };
type AgentOperation = { id: string; amount: number; status: string; created_at: string; technician_id: string | null; customer_id: string | null; note: string | null };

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
  const [query, setQuery] = useState('');
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const rechargeRequestIds = useRef<Record<string, string>>({});
  const [customerQuery, setCustomerQuery] = useState('');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerAmounts, setCustomerAmounts] = useState<Record<string, string>>({});
  const customerRequestIds = useRef<Record<string, { amount: number; id: string }>>({});
  const [operations, setOperations] = useState<AgentOperation[]>([]);

  const load = useCallback(async () => {
    if (!profile?.id) return;
    const [{ data: agentData }, { data: walletData }, { data: operationData }] = await Promise.all([
      supabase.from('agents').select('shop_name, region, status, commission_rate, daily_limit, operation_limit').eq('id', profile.id).maybeSingle(),
      supabase.from('agent_wallets').select('balance').eq('agent_id', profile.id).maybeSingle(),
      supabase.from('agent_operations').select('id, amount, status, created_at, technician_id, customer_id, note').eq('agent_id', profile.id).order('created_at', { ascending: false }).limit(12),
    ]);
    setAgent(agentData as AgentSummary | null);
    setBalance(walletData?.balance == null ? null : Number(walletData.balance));
    setOperations((operationData || []) as AgentOperation[]);
  }, [profile?.id]);

  useEffect(() => { load(); }, [load]);
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const todayOperations = operations.filter((operation) => new Date(operation.created_at).toDateString() === new Date().toDateString());
  const todayTotal = todayOperations.reduce((total, operation) => total + Number(operation.amount || 0), 0);
  const searchTechnicians = async () => {
    const term = query.trim().replace(/[,%]/g, '');
    if (term.length < 2) return setTechnicians([]);
    const { data } = await supabase.from('profiles').select('id, full_name, phone, employee_code').eq('role', 'technician').or(`full_name.ilike.%${term}%,phone.ilike.%${term}%,employee_code.ilike.%${term}%`).limit(20);
    setTechnicians((data || []) as Technician[]);
  };
  const recharge = async (technician: Technician) => {
    const amount = Number(amounts[technician.id]);
    if (!Number.isFinite(amount) || amount <= 0) return Alert.alert('قيمة غير صحيحة', 'أدخل مبلغًا موجبًا.');
    if (balance != null && amount > balance) return Alert.alert('الرصيد غير كافٍ', 'لا يمكن شحن الفني بأكثر من رصيد الوكيل.');
    const requestKey = rechargeRequestIds.current[technician.id] || `agent-${technician.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    rechargeRequestIds.current[technician.id] = requestKey;
    const { error } = await supabase.rpc('agent_recharge_technician', { p_technician_id: technician.id, p_amount: amount, p_request_id: requestKey, p_note: `شحن للفني ${technician.full_name || technician.employee_code || technician.id}` });
    if (error) return Alert.alert('تعذر تنفيذ الشحن', error.message);
    setAmounts((current) => ({ ...current, [technician.id]: '' }));
    delete rechargeRequestIds.current[technician.id];
    await load();
    Alert.alert('تم الشحن', `تم شحن ${technician.full_name || 'الفني'} بمبلغ ${amount.toFixed(2)}.`);
  };
  const searchCustomers = async () => {
    const term = customerQuery.trim();
    if (term.length < 2) return setCustomers([]);
    const { data, error } = await supabase.rpc('find_customers_for_agent', { p_query: term });
    if (error) return Alert.alert('تعذر البحث', error.message);
    setCustomers((data || []) as Customer[]);
  };
  const rechargeCustomer = async (customer: Customer) => {
    const amount = Number(customerAmounts[customer.id]);
    if (!Number.isFinite(amount) || amount <= 0) return Alert.alert('قيمة غير صحيحة', 'أدخل مبلغًا موجبًا.');
    if (balance != null && amount > balance) return Alert.alert('الرصيد غير كافٍ', 'لا يمكن شحن الزبون بأكثر من رصيد الوكيل.');
    const previousRequest = customerRequestIds.current[customer.id];
    const requestId = previousRequest?.amount === amount ? previousRequest.id : createRequestId();
    customerRequestIds.current[customer.id] = { amount, id: requestId };
    const { data, error } = await supabase.rpc('agent_topup_customer', {
      p_customer_id: customer.id,
      p_amount: amount,
      p_request_id: requestId,
    });
    if (error) return Alert.alert('تعذر تنفيذ الشحن', error.message);
    const result = data as { success?: boolean; new_balance?: number } | null;
    if (!result?.success) return Alert.alert('تعذر تنفيذ الشحن', 'لم يتم تسجيل العملية؛ حدّث الصفحة وتحقق من رصيد الوكيل.');
    setCustomerAmounts((current) => ({ ...current, [customer.id]: '' }));
    delete customerRequestIds.current[customer.id];
    await load();
    Alert.alert('تم الشحن', `تمت إضافة ${amount.toFixed(2)} د.ل إلى محفظة ${customer.full_name || 'الزبون'}.`);
  };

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
      <View style={[styles.activityCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <View style={styles.activityHeader}><View style={styles.cardHeader}><History color={colors.primary} size={20} /><Text style={[styles.cardTitle, { color: colors.text }]}>نشاط اليوم</Text></View><Text style={[styles.activityTotal, { color: colors.primary }]}>{todayTotal.toFixed(2)} د.ل</Text></View>
        <Text style={[styles.meta, { color: colors.subtext }]}>العمليات المكتملة اليوم: {todayOperations.filter((operation) => operation.status === 'completed').length}</Text>
        {operations.slice(0, 5).map((operation) => <View key={operation.id} style={[styles.operationRow, { borderTopColor: colors.border }]}><ArrowUpRight color={colors.success} size={16} /><View style={{ flex: 1 }}><Text style={[styles.operationText, { color: colors.text }]}>{operation.customer_id ? 'شحن محفظة زبون' : 'شحن محفظة فني'}</Text><Text style={[styles.meta, { color: colors.subtext }]}>{new Date(operation.created_at).toLocaleString('ar-LY')}</Text></View><Text style={[styles.operationAmount, { color: colors.text }]}>{Number(operation.amount).toFixed(2)} د.ل</Text></View>)}
        {operations.length === 0 && <Text style={[styles.meta, { color: colors.subtext, marginTop: 10 }]}>لا توجد عمليات مسجلة بعد.</Text>}
      </View>
      <View style={[styles.rechargeCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>شحن رصيد فني</Text>
        <Text style={[styles.meta, { color: colors.subtext }]}>ابحث باسم الفني أو هاتفه أو كود الموظف.</Text>
        <View style={[styles.search, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder }]}><Search color={colors.subtext} size={18} /><TextInput value={query} onChangeText={setQuery} onSubmitEditing={searchTechnicians} placeholder="اسم الفني أو الكود" placeholderTextColor={colors.subtext} style={[styles.searchInput, { color: colors.text }]} /><AppButton onPress={searchTechnicians}><Text style={[styles.searchButton, { color: colors.primary }]}>بحث</Text></AppButton></View>
        {technicians.map((technician) => <View key={technician.id} style={[styles.techRow, { borderTopColor: colors.border }]}><View style={{ flex: 1 }}><Text style={[styles.name, { color: colors.text }]}>{technician.full_name || 'فني'}</Text><Text style={[styles.meta, { color: colors.subtext }]}>الكود: {technician.employee_code || '—'} · {technician.phone || '—'}</Text></View><TextInput value={amounts[technician.id] || ''} onChangeText={(v) => setAmounts((current) => ({ ...current, [technician.id]: v }))} keyboardType="decimal-pad" placeholder="المبلغ" placeholderTextColor={colors.subtext} style={[styles.amount, { color: colors.text, borderColor: colors.inputBorder }]} /><AppButton style={[styles.send, { backgroundColor: colors.primary }]} onPress={() => recharge(technician)}><Send color="#fff" size={16} /></AppButton></View>)}
      </View>
      <View style={[styles.rechargeCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>شحن محفظة زبون</Text>
        <Text style={[styles.meta, { color: colors.subtext }]}>ابحث باسم الزبون أو رقم هاتف الحساب.</Text>
        <View style={[styles.search, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder }]}><Search color={colors.subtext} size={18} /><TextInput value={customerQuery} onChangeText={setCustomerQuery} onSubmitEditing={searchCustomers} placeholder="اسم الزبون أو هاتفه" placeholderTextColor={colors.subtext} style={[styles.searchInput, { color: colors.text }]} /><AppButton onPress={searchCustomers}><Text style={[styles.searchButton, { color: colors.primary }]}>بحث</Text></AppButton></View>
        {customers.map((customer) => <View key={customer.id} style={[styles.techRow, { borderTopColor: colors.border }]}><View style={{ flex: 1 }}><Text style={[styles.name, { color: colors.text }]}>{customer.full_name || 'زبون'}</Text><Text style={[styles.meta, { color: colors.subtext }]}>{customer.phone || '—'}</Text></View><TextInput value={customerAmounts[customer.id] || ''} onChangeText={(v) => setCustomerAmounts((current) => ({ ...current, [customer.id]: v }))} keyboardType="decimal-pad" placeholder="المبلغ" placeholderTextColor={colors.subtext} style={[styles.amount, { color: colors.text, borderColor: colors.inputBorder }]} /><AppButton style={[styles.send, { backgroundColor: colors.primary }]} onPress={() => rechargeCustomer(customer)}><Send color="#fff" size={16} /></AppButton></View>)}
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
  activityCard: { borderWidth: 1, borderRadius: 16, padding: 15, gap: 8 }, activityHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, activityTotal: { fontFamily: 'Cairo-Bold', fontSize: 17 }, operationRow: { borderTopWidth: 1, paddingTop: 9, flexDirection: 'row', alignItems: 'center', gap: 7 }, operationText: { fontFamily: 'Cairo-SemiBold', fontSize: 13 }, operationAmount: { fontFamily: 'Cairo-Bold', fontSize: 13 },
  rechargeCard: { borderWidth: 1, borderRadius: 16, padding: 15, gap: 10 }, search: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingHorizontal: 9 }, searchInput: { flex: 1, paddingVertical: 10, textAlign: 'right', fontFamily: 'Cairo-Regular' }, searchButton: { fontFamily: 'Cairo-Bold', padding: 5 }, techRow: { borderTopWidth: 1, paddingTop: 10, flexDirection: 'row', alignItems: 'center', gap: 7 }, name: { fontFamily: 'Cairo-Bold', fontSize: 14 }, amount: { width: 70, borderWidth: 1, borderRadius: 8, padding: 8, textAlign: 'center' }, send: { padding: 10, borderRadius: 8 },
});
