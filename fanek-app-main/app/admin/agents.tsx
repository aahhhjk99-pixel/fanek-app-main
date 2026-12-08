import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronLeft, Coins, Search, ShieldCheck, Save, UserPlus } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';

type Person = { id: string; full_name: string; phone: string | null; employee_code?: string | null; role: string; commission_rate?: number; agent?: { shop_name: string; status: string } | null; wallet?: { balance: number } | null };
type Override = { guarantee_enabled: boolean; guarantee_percent: number; inspection_fee_enabled: boolean; inspection_fee: number; push_enabled: boolean };

const requestId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export default function AdminAgentsScreen() {
  const { colors } = useTheme();
  const { profile } = useAuth();
  const [query, setQuery] = useState('');
  const [agents, setAgents] = useState<Person[]>([]);
  const [technicians, setTechnicians] = useState<Person[]>([]);
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const requestIds = useRef<Record<string, string>>({});
  const [newAgent, setNewAgent] = useState({ fullName: '', phone: '', password: '', employeeCode: '', shopName: '', region: '' });

  const load = useCallback(async () => {
    const [{ data: agentRows }, { data: techRows }, { data: walletRows }, { data: overrideRows }] = await Promise.all([
      supabase.from('agents').select('id, shop_name, status, commission_rate, profile:profiles!agents_id_fkey(id, full_name, phone, employee_code, role)').order('created_at', { ascending: false }).limit(100),
      supabase.from('profiles').select('id, full_name, phone, employee_code, role, commission_rate').eq('role', 'technician').order('full_name').limit(200),
      supabase.from('agent_wallets').select('agent_id, balance').limit(200),
      supabase.from('technician_financial_overrides').select('technician_id, guarantee_enabled, guarantee_percent, inspection_fee_enabled, inspection_fee, push_enabled').limit(200),
    ]);
    const normalizedAgents = (agentRows || []).map((row: any) => ({ ...row.profile, agent: { shop_name: row.shop_name, status: row.status } })) as Person[];
    setAgents(normalizedAgents);
    setTechnicians((techRows || []) as Person[]);
    setBalances(Object.fromEntries((walletRows || []).map((row: any) => [row.agent_id, Number(row.balance) || 0])));
    setOverrides(Object.fromEntries((overrideRows || []).map((row: any) => [row.technician_id, row as Override])));
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);
  const filteredAgents = useMemo(() => agents.filter((p) => `${p.full_name} ${p.phone || ''} ${p.employee_code || ''}`.toLowerCase().includes(query.toLowerCase())), [agents, query]);
  const filteredTechs = useMemo(() => technicians.filter((p) => `${p.full_name} ${p.phone || ''} ${p.employee_code || ''}`.toLowerCase().includes(query.toLowerCase())), [technicians, query]);

  const creditAgent = async (agentId: string) => {
    const amount = Number(amounts[agentId]);
    if (!Number.isFinite(amount) || amount <= 0) return Alert.alert('قيمة غير صحيحة', 'أدخل مبلغًا موجبًا.');
    const requestKey = requestIds.current[agentId] || requestId(`admin-agent-${agentId}`);
    requestIds.current[agentId] = requestKey;
    const { error } = await supabase.rpc('admin_adjust_agent_wallet', { p_agent_id: agentId, p_amount: amount, p_reason: 'شحن من لوحة الإدارة', p_request_id: requestKey });
    if (error) return Alert.alert('فشل الشحن', error.message);
    setAmounts((current) => ({ ...current, [agentId]: '' }));
    delete requestIds.current[agentId];
    await load();
    Alert.alert('تم', 'تم شحن رصيد الوكيل وتسجيل العملية في السجل المالي.');
  };

  const saveOverride = async (tech: Person) => {
    const value = overrides[tech.id] || { guarantee_enabled: true, guarantee_percent: 2, inspection_fee_enabled: true, inspection_fee: 20, push_enabled: true };
    const { error } = await supabase.rpc('admin_set_technician_financial_override', { p_technician_id: tech.id, p_guarantee_enabled: value.guarantee_enabled, p_guarantee_percent: Number(value.guarantee_percent), p_inspection_fee_enabled: value.inspection_fee_enabled, p_inspection_fee: Number(value.inspection_fee), p_push_enabled: value.push_enabled });
    if (error) return Alert.alert('فشل الحفظ', error.message);
    Alert.alert('تم', `تم حفظ إعدادات ${tech.full_name || 'الفني'}`);
  };

  const updateOverride = (id: string, patch: Partial<Override>) => setOverrides((current) => {
    const base: Override = { guarantee_enabled: true, guarantee_percent: 2, inspection_fee_enabled: true, inspection_fee: 20, push_enabled: true };
    return { ...current, [id]: { ...base, ...(current[id] || {}), ...patch } };
  });

  const createAgent = async () => {
    if (!newAgent.fullName.trim() || !newAgent.phone.trim() || newAgent.password.length < 8) return Alert.alert('بيانات ناقصة', 'أدخل الاسم والهاتف وكلمة مرور من 8 أحرف على الأقل.');
    const { error } = await supabase.functions.invoke('admin-manage-agent', { body: { action: 'create', ...newAgent } });
    if (error) return Alert.alert('تعذر إنشاء الوكيل', error.message);
    setNewAgent({ fullName: '', phone: '', password: '', employeeCode: '', shopName: '', region: '' });
    await load();
    Alert.alert('تم', 'تم إنشاء حساب الوكيل ومحفظته.');
  };

  if (profile?.role !== 'admin') return null;
  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}><AppButton onPress={() => router.back()}><ChevronLeft color={colors.text} size={24} /></AppButton><Text style={[styles.headerTitle, { color: colors.text }]}>الوكلاء والضبط المالي</Text><View style={{ width: 30 }} /></View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={[styles.search, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder }]}><Search color={colors.subtext} size={18} /><TextInput value={query} onChangeText={setQuery} placeholder="ابحث بالاسم أو الهاتف أو كود الموظف" placeholderTextColor={colors.subtext} style={[styles.searchInput, { color: colors.text }]} /></View>
        <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}><Text style={[styles.sectionTitle, { color: colors.text }]}>إنشاء وكيل</Text><TextInput value={newAgent.fullName} onChangeText={(v) => setNewAgent((x) => ({ ...x, fullName: v }))} placeholder="اسم الوكيل" placeholderTextColor={colors.subtext} style={[styles.formInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]} /><TextInput value={newAgent.phone} onChangeText={(v) => setNewAgent((x) => ({ ...x, phone: v }))} placeholder="رقم الهاتف" placeholderTextColor={colors.subtext} keyboardType="phone-pad" style={[styles.formInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]} /><View style={styles.actionRow}><TextInput value={newAgent.employeeCode} onChangeText={(v) => setNewAgent((x) => ({ ...x, employeeCode: v }))} placeholder="كود الموظف" placeholderTextColor={colors.subtext} style={[styles.formInput, styles.halfInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]} /><TextInput value={newAgent.password} onChangeText={(v) => setNewAgent((x) => ({ ...x, password: v }))} placeholder="كلمة المرور" placeholderTextColor={colors.subtext} secureTextEntry style={[styles.formInput, styles.halfInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]} /></View><AppButton style={[styles.saveButton, { backgroundColor: colors.primary }]} onPress={createAgent}><UserPlus color="#fff" size={17} /><Text style={styles.buttonText}>إنشاء الحساب والمحفظة</Text></AppButton><Text style={[styles.meta, { color: colors.subtext }]}>يتطلب نشر Edge Function باسم admin-manage-agent؛ لا يتم استخدام service role داخل التطبيق.</Text></View>
        <View style={[styles.info, { backgroundColor: colors.primaryLight, borderColor: colors.primary }]}><Text style={[styles.infoText, { color: colors.text }]}>شحن الوكيل يزيد رصيده فقط. شحن الفني يتم من تطبيق الوكيل عبر دالة محمية، ويُرفض تلقائيًا عند نفاد الرصيد أو تجاوز الحدود.</Text></View>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>الوكلاء</Text>
        {loading ? <Text style={[styles.meta, { color: colors.subtext }]}>جاري التحميل...</Text> : filteredAgents.map((agent) => (
          <View key={agent.id} style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
            <View style={styles.row}><UserPlus color={colors.primary} size={20} /><View style={{ flex: 1 }}><Text style={[styles.name, { color: colors.text }]}>{agent.full_name || agent.agent?.shop_name || 'وكيل'}</Text><Text style={[styles.meta, { color: colors.subtext }]}>الكود: {agent.employee_code || 'غير محدد'} · {agent.phone || 'بدون هاتف'}</Text></View><Text style={[styles.balance, { color: colors.success }]}>{(balances[agent.id] || 0).toFixed(2)} د.ل</Text></View>
            <View style={styles.actionRow}><TextInput value={amounts[agent.id] || ''} onChangeText={(v) => setAmounts((current) => ({ ...current, [agent.id]: v }))} keyboardType="decimal-pad" placeholder="المبلغ" placeholderTextColor={colors.subtext} style={[styles.amountInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]} /><AppButton style={[styles.creditButton, { backgroundColor: colors.primary }]} onPress={() => creditAgent(agent.id)}><Coins color="#fff" size={17} /><Text style={styles.buttonText}>شحن الوكيل</Text></AppButton></View>
          </View>
        ))}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>إعدادات كل فني</Text>
        {filteredTechs.map((tech) => { const value = overrides[tech.id] || { guarantee_enabled: true, guarantee_percent: 2, inspection_fee_enabled: true, inspection_fee: 20, push_enabled: true }; return <View key={tech.id} style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}><View style={styles.row}><ShieldCheck color={colors.accent} size={20} /><View style={{ flex: 1 }}><Text style={[styles.name, { color: colors.text }]}>{tech.full_name || 'فني'}</Text><Text style={[styles.meta, { color: colors.subtext }]}>الكود: {tech.employee_code || 'غير محدد'} · العمولة: {tech.commission_rate ?? 15}%</Text></View></View><View style={styles.fieldRow}><Text style={[styles.label, { color: colors.text }]}>ضمان %</Text><TextInput value={String(value.guarantee_percent)} onChangeText={(v) => updateOverride(tech.id, { guarantee_percent: Number(v) || 0 })} keyboardType="decimal-pad" style={[styles.smallInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]} /><Text style={[styles.label, { color: colors.text }]}>رسوم المعاينة</Text><TextInput value={String(value.inspection_fee)} onChangeText={(v) => updateOverride(tech.id, { inspection_fee: Number(v) || 0 })} keyboardType="decimal-pad" style={[styles.smallInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]} /></View><View style={styles.actionRow}><AppButton style={[styles.toggle, { backgroundColor: value.guarantee_enabled ? colors.success : colors.border }]} onPress={() => updateOverride(tech.id, { guarantee_enabled: !value.guarantee_enabled })}><Text style={styles.buttonText}>الضمان: {value.guarantee_enabled ? 'مفعل' : 'متوقف'}</Text></AppButton><AppButton style={[styles.toggle, { backgroundColor: value.inspection_fee_enabled ? colors.success : colors.border }]} onPress={() => updateOverride(tech.id, { inspection_fee_enabled: !value.inspection_fee_enabled })}><Text style={styles.buttonText}>المعاينة: {value.inspection_fee_enabled ? 'مفعلة' : 'متوقفة'}</Text></AppButton><AppButton style={[styles.toggle, { backgroundColor: value.push_enabled ? colors.primary : colors.border }]} onPress={() => updateOverride(tech.id, { push_enabled: !value.push_enabled })}><Text style={styles.buttonText}>Push: {value.push_enabled ? 'مفعل' : 'متوقف'}</Text></AppButton></View><AppButton style={[styles.saveButton, { backgroundColor: colors.accent }]} onPress={() => saveOverride(tech)}><Save color={colors.text} size={17} /><Text style={[styles.saveText, { color: colors.text }]}>حفظ إعدادات الفني</Text></AppButton></View>; })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({ container: { flex: 1 }, header: { paddingTop: 48, paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, headerTitle: { fontFamily: 'Cairo-Bold', fontSize: 19 }, body: { padding: 16, paddingBottom: 40, gap: 12 }, search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 }, searchInput: { flex: 1, paddingVertical: 12, fontFamily: 'Cairo-Regular', textAlign: 'right' }, formInput: { borderWidth: 1, borderRadius: 10, padding: 10, fontFamily: 'Cairo-Regular', textAlign: 'right' }, halfInput: { flex: 1 }, info: { borderWidth: 1, borderRadius: 12, padding: 12 }, infoText: { fontFamily: 'Cairo-Regular', fontSize: 12, lineHeight: 20 }, sectionTitle: { fontFamily: 'Cairo-Bold', fontSize: 18, marginTop: 8 }, card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 }, row: { flexDirection: 'row', alignItems: 'center', gap: 9 }, name: { fontFamily: 'Cairo-Bold', fontSize: 15 }, meta: { fontFamily: 'Cairo-Regular', fontSize: 12 }, balance: { fontFamily: 'Cairo-Bold', fontSize: 14 }, actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 }, amountInput: { flex: 1, borderWidth: 1, borderRadius: 10, padding: 10, fontFamily: 'Cairo-Regular', textAlign: 'right' }, creditButton: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 13 }, buttonText: { color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 12 }, fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 6 }, label: { fontFamily: 'Cairo-Regular', fontSize: 12 }, smallInput: { width: 62, borderWidth: 1, borderRadius: 9, padding: 8, textAlign: 'center' }, toggle: { flex: 1, borderRadius: 9, paddingHorizontal: 6 }, saveButton: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, borderRadius: 10, padding: 12 }, saveText: { fontFamily: 'Cairo-Bold', fontSize: 13 } });
