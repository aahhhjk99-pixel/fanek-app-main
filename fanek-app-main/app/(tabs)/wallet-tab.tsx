import { useState, useEffect, useCallback } from 'react';
import { router } from 'expo-router';
import {
  View, Text, StyleSheet, ScrollView, RefreshControl,
  Modal, TextInput, ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Wallet as WalletIcon, TrendingUp, Receipt, AlertCircle, Plus, Smartphone } from 'lucide-react-native';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { AppButton } from '@/components/AppButton';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/lib/toast';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { CURRENCY } from '@/lib/constants';
import { reportNativeScroll } from '@/lib/tab-bar-scroll';
import type { Wallet, LedgerEntry, RechargeRequest, RechargeCompany, CustomerWalletTransaction } from '@/types/database';

const VOUCHER_VALUES = [5, 10, 20, 50, 100];

export default function WalletTabScreen() {
  const { profile } = useAuth();
  const { colors } = useTheme();
  const { show } = useToast();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [recharges, setRecharges] = useState<RechargeRequest[]>([]);
  const [customerBalance, setCustomerBalance] = useState(0);
  const [customerTransactions, setCustomerTransactions] = useState<CustomerWalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [showTopup, setShowTopup] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState<RechargeCompany>('libyana');
  const [selectedValue, setSelectedValue] = useState(20);
  const [voucherCode, setVoucherCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!profile) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      if (profile.role === 'customer') {
        const { error: ensureError } = await supabase.rpc('ensure_customer_wallet');
        if (ensureError) throw ensureError;
        const [{ data: walletData, error: walletError }, { data: transactionData, error: transactionError }, { data: rechargeData, error: rechargeError }] = await Promise.all([
          supabase.from('customer_wallets').select('balance').eq('customer_id', profile.id).maybeSingle(),
          supabase.from('customer_wallet_transactions').select('*').eq('customer_id', profile.id).order('created_at', { ascending: false }).limit(50),
          supabase.from('recharge_requests').select('*').eq('customer_id', profile.id).order('created_at', { ascending: false }).limit(10),
        ]);
        if (walletError || transactionError || rechargeError) throw walletError || transactionError || rechargeError;
        setCustomerBalance(Number(walletData?.balance || 0));
        setCustomerTransactions((transactionData as CustomerWalletTransaction[]) || []);
        setRecharges((rechargeData as RechargeRequest[]) || []);
        return;
      }
      const { data: walletData, error: walletError } = await supabase
        .from('wallets')
        .select('*')
        .eq('technician_id', profile.id)
        .maybeSingle();
      if (walletError) throw walletError;
      setWallet(walletData as Wallet | null);

      const { data: ledgerData, error: ledgerError } = await supabase
        .from('financial_ledger')
        .select('*')
        .eq('technician_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (ledgerError) throw ledgerError;
      setLedger((ledgerData as LedgerEntry[]) || []);

      const { data: rechargeData, error: rechargeError } = await supabase
        .from('recharge_requests')
        .select('*')
        .eq('technician_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(10);
      if (rechargeError) throw rechargeError;
      setRecharges((rechargeData as RechargeRequest[]) || []);
    } catch {
      show('تعذر تحميل بيانات المحفظة. تحقق من اتصالك ثم أعد المحاولة.', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profile, show]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleOpenLedger = () => router.push('/ledger' as any);
  const handleOpenTopup = () => setShowTopup(true);
  const handleCloseTopup = () => setShowTopup(false);
  const handleSelectLibyana = () => setSelectedCompany('libyana');
  const handleSelectMadar = () => setSelectedCompany('al_madar');
  const handleSelectVoucherValue = (value: number) => () => setSelectedValue(value);
  const handleRefresh = () => {
    setRefreshing(true);
    return loadData();
  };

  const balance = wallet?.balance ?? 0;
  const isBlocked = balance <= 0;
  const isCustomer = profile?.role === 'customer';

  const submitTopup = async () => {
    if (!profile) return;
    if (!voucherCode.trim()) {
      show('أدخل كود التعبئة', 'error');
      return;
    }
    setSubmitting(true);
    try {
      if (profile.role === 'customer') {
        const { data, error } = await supabase.rpc('create_customer_recharge_request', {
          p_company: selectedCompany,
          p_voucher_value: selectedValue,
          p_voucher_code: voucherCode.trim(),
        });
        if (error) throw new Error(error.message);
        if (!(data as { success?: boolean } | null)?.success) throw new Error('تعذر إنشاء طلب الشحن');
      } else {
        const { error } = await supabase.from('recharge_requests').insert({
          technician_id: profile.id,
          company: selectedCompany,
          voucher_value: selectedValue,
          voucher_code: voucherCode.trim(),
          status: 'pending',
        });
        if (error) throw new Error(error.message);
      }
      show('تم إرسال طلب الشحن للمراجعة', 'success');
      setShowTopup(false);
      setVoucherCode('');
      loadData();
    } catch {
      show('تعذر إرسال طلب الشحن. تحقق من البيانات والاتصال ثم حاول مجدداً.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const companyLabel = (c: RechargeCompany) => c === 'libyana' ? 'ليبيانا' : 'المدار';
  const rechargeStatusLabels: Record<string, string> = {
    pending: 'قيد المراجعة',
    approved: 'تمت الموافقة',
    rejected: 'مرفوض',
  };
  const rechargeStatusColors: Record<string, string> = {
    pending: '#f59e0b',
    approved: '#16a34a',
    rejected: '#ef4444',
  };

  if (isCustomer) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bg }]}>
        <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>محفظة الزبون</Text>
        </View>
        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} onScroll={(e) => reportNativeScroll(e.nativeEvent.contentOffset.y)} scrollEventThrottle={16} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}>
          <View style={[styles.customerCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
            <View style={[styles.customerIcon, { backgroundColor: colors.primaryLight }]}><WalletIcon color={colors.primary} size={28} /></View>
            <Text style={[styles.customerTitle, { color: colors.text }]}>محفظة الزبون</Text>
            <Text style={[styles.customerBalance, { color: colors.primary }]}>{formatCurrency(customerBalance)}</Text>
            <Text style={[styles.customerHint, { color: colors.subtext }]}>رصيدك متاح لدفع فواتير الصيانة مباشرة من التطبيق.</Text>
          </View>
          <AppButton style={[styles.customerAction, { backgroundColor: colors.primary }]} onPress={handleOpenTopup}>
            <Plus color="#fff" size={19} /><Text style={styles.topupBtnText}>شحن المحفظة ببطاقات ليبيانا أو المدار</Text>
          </AppButton>
          <View style={[styles.customerCard, { backgroundColor: colors.cardBg, borderColor: colors.border, alignItems: 'flex-start', padding: 16 }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>الشحن عبر وكيل فنّيك</Text>
            <Text style={[styles.customerHint, { color: colors.subtext, textAlign: 'right' }]}>اطلب من الوكيل شحن محفظتك باستخدام رقم هاتف حسابك. لا تحتاج إلى رمز فني أو رمز وكيل.</Text>
          </View>
          <AppButton style={[styles.customerAction, { backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border }]} onPress={() => router.push('/(tabs)/orders' as any)}>
            <Receipt color={colors.primary} size={19} /><Text style={[styles.topupBtnText, { color: colors.text }]}>عرض طلباتي ومدفوعاتي</Text>
          </AppButton>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>طلبات شحن البطاقات</Text>
          {recharges.length === 0 ? <Text style={[styles.emptyText, { color: colors.subtext }]}>لا توجد طلبات شحن حالياً</Text> : recharges.map((request) => (
            <View key={request.id} style={[styles.rechargeCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
              <View style={{ flex: 1 }}><Text style={[styles.rechargeCompany, { color: colors.text }]}>{companyLabel(request.company)} · {formatCurrency(request.voucher_value)}</Text><Text style={[styles.rechargeDate, { color: colors.subtext }]}>{formatDateTime(request.created_at)}</Text></View>
              <Text style={[styles.rechargeStatusText, { color: rechargeStatusColors[request.status] }]}>{rechargeStatusLabels[request.status]}</Text>
            </View>
          ))}
          <Text style={[styles.sectionTitle, { color: colors.text }]}>سجل المحفظة</Text>
          {loading ? <ActivityIndicator color={colors.primary} /> : customerTransactions.length === 0 ? <Text style={[styles.emptyText, { color: colors.subtext }]}>لا توجد حركات مالية للعرض حالياً</Text> : customerTransactions.map((entry) => {
            const positive = entry.amount > 0;
            const labels: Record<string, string> = { recharge: 'شحن بطاقة', agent_recharge: 'شحن من وكيل فنّيك', invoice_payment: 'دفع فاتورة', refund: 'استرداد', admin_adjustment: 'تسوية إدارية' };
            return <View key={entry.id} style={[styles.ledgerCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}><View style={[styles.ledgerIcon, { backgroundColor: positive ? '#dcfce7' : '#fee2e2' }]}><Text style={[styles.ledgerIconText, { color: positive ? '#16a34a' : '#ef4444' }]}>{positive ? '+' : '−'}</Text></View><View style={{ flex: 1 }}><Text style={[styles.ledgerType, { color: colors.text }]}>{labels[entry.type] || entry.type}</Text><Text style={[styles.ledgerDate, { color: colors.subtext }]}>{formatDateTime(entry.created_at)}</Text><Text style={[styles.ledgerDesc, { color: colors.subtext }]} numberOfLines={1}>{entry.description}</Text></View><View style={{ alignItems: 'flex-end' }}><Text style={[styles.ledgerAmount, { color: positive ? '#16a34a' : '#ef4444' }]}>{positive ? '+' : ''}{formatCurrency(Math.abs(entry.amount))}</Text><Text style={[styles.ledgerBalance, { color: colors.subtext }]}>{formatCurrency(entry.balance_after)}</Text></View></View>;
          })}
        </ScrollView>
        <Modal visible={showTopup} animationType="slide" transparent onRequestClose={handleCloseTopup}>
          <View style={styles.modalOverlay}><View style={[styles.modalContent, { backgroundColor: colors.cardBg }]}>
            <View style={styles.modalHeader}><Text style={[styles.modalTitle, { color: colors.text }]}>طلب شحن المحفظة</Text><AppButton onPress={handleCloseTopup} variant="ghost"><Text style={[styles.modalClose, { color: colors.subtext }]}>إغلاق</Text></AppButton></View>
            <Text style={[styles.modalLabel, { color: colors.text }]}>اختر شركة الاتصالات</Text>
            <View style={styles.companyRow}>{(['libyana', 'al_madar'] as RechargeCompany[]).map((item) => <AppButton key={item} style={[styles.companyBtn, { borderColor: selectedCompany === item ? colors.primary : colors.border }, selectedCompany === item && { backgroundColor: colors.primary }]} onPress={() => setSelectedCompany(item)} variant="outline"><Smartphone color={selectedCompany === item ? '#fff' : colors.primary} size={19} /><Text style={[styles.companyBtnText, { color: selectedCompany === item ? '#fff' : colors.text }]}>{companyLabel(item)}</Text></AppButton>)}</View>
            <Text style={[styles.modalLabel, { color: colors.text }]}>قيمة البطاقة</Text>
            <View style={styles.valuesRow}>{VOUCHER_VALUES.map((value) => <AppButton key={value} style={[styles.valueBtn, { borderColor: selectedValue === value ? colors.primary : colors.border }, selectedValue === value && { backgroundColor: colors.primary }]} onPress={handleSelectVoucherValue(value)} variant="outline"><Text style={[styles.valueBtnText, { color: selectedValue === value ? '#fff' : colors.text }]}>{value} {CURRENCY}</Text></AppButton>)}</View>
            <TextInput value={voucherCode} onChangeText={setVoucherCode} placeholder="كود بطاقة التعبئة" placeholderTextColor={colors.subtext} keyboardType="number-pad" style={[styles.codeInput, { backgroundColor: colors.bg, color: colors.text, borderColor: colors.border }]} />
            <Text style={[styles.modalNote, { color: colors.subtext }]}>يُضاف الرصيد بعد مراجعة واعتماد طلب الشحن من الإدارة.</Text>
            <AppButton style={[styles.submitBtn, { backgroundColor: colors.primary }, submitting && styles.submitBtnDisabled]} onPress={submitTopup} disabled={submitting}>{submitting ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.submitBtnText}>إرسال طلب الشحن</Text>}</AppButton>
          </View></View>
        </Modal>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg || colors.cardBg, borderBottomColor: colors.border }]}>
        <Text style={[styles.headerTitle, { color: colors.text }]}>محفظتي</Text>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(e) => reportNativeScroll(e.nativeEvent.contentOffset.y)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
      >
        {/* كرت المحفظة متدرج بلون أزرق فاخر ثابت في الوضعين */}
        <LinearGradient
          colors={['#1d4ed8', '#2563eb']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.balanceCard}
        >
          <View style={styles.balanceRow}>
            <WalletIcon color="rgba(255,255,255,0.9)" size={22} />
            <Text style={styles.balanceLabel}>الرصيد الحالي</Text>
          </View>
          <Text style={styles.balanceAmount}>{formatCurrency(balance)}</Text>
          
          {isBlocked && (
            <View style={styles.blockedBanner}>
              <AlertCircle color="#fff" size={16} />
              <Text style={styles.blockedText}>
                رصيدك صفر - لا يمكنك استقبال طلبات جديدة
              </Text>
            </View>
          )}

          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <TrendingUp color="rgba(255,255,255,0.8)" size={16} />
              <Text style={styles.statLabel}>إجمالي الأرباح</Text>
              <Text style={styles.statValue}>{formatCurrency(wallet?.total_earnings ?? 0)}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Receipt color="rgba(255,255,255,0.8)" size={16} />
              <Text style={styles.statLabel}>إجمالي العمولات</Text>
              <Text style={styles.statValue}>{formatCurrency(wallet?.total_commission ?? 0)}</Text>
            </View>
          </View>
        </LinearGradient>

        <AppButton
          style={[styles.topupBtn, { backgroundColor: colors.primary }]}
          onPress={handleOpenTopup}
          variant="primary"
          accessibilityLabel="شحن الرصيد عبر كارت تعبئة"
        >
          <Plus color="#fff" size={20} />
          <Text style={styles.topupBtnText}>شحن الرصيد عبر كارت تعبئة</Text>
        </AppButton>

        <View style={[styles.agentHintCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 6 }]}>شحن عبر وكيل فنّيك</Text>
          <Text style={[styles.customerHint, { color: colors.subtext, textAlign: 'right' }]}>
            من الشاشة الرئيسية للفني أنشئ «رمز شحن للوكيل»، ثم أعطِ الرمز ورقم هاتفك للوكيل ليتم شحن محفظتك فوراً — بنفس نظام شحن الزبون.
          </Text>
        </View>

        {recharges.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>طلبات الشحن</Text>
            {recharges.map((req) => (
              <View key={req.id} style={[styles.rechargeCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
                <View style={[styles.rechargeIcon, { backgroundColor: req.company === 'libyana' ? '#dcfce7' : '#dbeafe' }]}>
                  <Smartphone color={req.company === 'libyana' ? '#16a34a' : '#2563eb'} size={18} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rechargeCompany, { color: colors.text }]}>{companyLabel(req.company)} • {formatCurrency(req.voucher_value)}</Text>
                  <Text style={[styles.rechargeCode, { color: colors.subtext }]} numberOfLines={1}>كود: {req.voucher_code}</Text>
                  <Text style={[styles.rechargeDate, { color: colors.subtext }]}>{formatDateTime(req.created_at)}</Text>
                </View>
                <View style={[styles.rechargeStatusBadge, { backgroundColor: rechargeStatusColors[req.status] + '20' }]}>
                  <Text style={[styles.rechargeStatusText, { color: rechargeStatusColors[req.status] }]}>
                    {rechargeStatusLabels[req.status]}
                  </Text>
                </View>
              </View>
            ))}
          </>
        )}

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>السجل المالي</Text>
          <AppButton onPress={handleOpenLedger} variant="ghost" accessibilityLabel="عرض كل الحركات المالية">
            <Text style={[styles.viewAllText, { color: colors.primary }]}>عرض الكل</Text>
          </AppButton>
        </View>

        {loading ? (
          <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 20 }} />
        ) : ledger.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.subtext }]}>لا توجد حركات مالية</Text>
        ) : (
          ledger.slice(0, 20).map((entry) => {
            const isPositive = entry.amount > 0;
            const typeLabels: Record<string, string> = {
              earnings: 'أرباح',
              commission: 'عمولة',
              signup_bonus: 'مكافأة تسجيل',
              admin_credit: 'شحن من الأدمن',
              admin_debit: 'خصم من الأدمن',
              payout: 'سحب',
              recharge: 'شحن محفظة',
            };
            return (
              <View key={entry.id} style={[styles.ledgerCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
                <View style={[styles.ledgerIcon, { backgroundColor: isPositive ? '#dcfce7' : '#fee2e2' }]}>
                  <Text style={[styles.ledgerIconText, { color: isPositive ? '#16a34a' : '#ef4444' }]}>
                    {isPositive ? '+' : '-'}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.ledgerType, { color: colors.text }]}>{typeLabels[entry.type] || entry.type}</Text>
                  <Text style={[styles.ledgerDate, { color: colors.subtext }]}>{formatDateTime(entry.created_at)}</Text>
                  {entry.description ? (
                    <Text style={[styles.ledgerDesc, { color: colors.subtext }]} numberOfLines={1}>{entry.description}</Text>
                  ) : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.ledgerAmount, { color: isPositive ? '#16a34a' : '#ef4444' }]}>
                    {isPositive ? '+' : ''}{formatCurrency(Math.abs(entry.amount))}
                  </Text>
                  <Text style={[styles.ledgerBalance, { color: colors.subtext }]}>{formatCurrency(entry.balance_after)}</Text>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Top-up Modal */}
      <Modal visible={showTopup} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.cardBg }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>شحن المحفظة</Text>
              <AppButton onPress={handleCloseTopup} variant="ghost" accessibilityLabel="إغلاق نافذة الشحن">
                <Text style={[styles.modalClose, { color: colors.subtext }]}>إغلاق</Text>
              </AppButton>
            </View>

            <Text style={[styles.modalLabel, { color: colors.text }]}>اختر شركة الاتصالات</Text>
            <View style={styles.companyRow}>
              <AppButton
                style={[
                  styles.companyBtn, 
                  { borderColor: selectedCompany === 'libyana' ? '#16a34a' : colors.border }, 
                  selectedCompany === 'libyana' && { backgroundColor: '#dcfce720' }
                ]}
                onPress={handleSelectLibyana}
                variant="outline"
                accessibilityLabel="اختيار ليبيانا"
              >
                <Smartphone color="#16a34a" size={20} />
                <Text style={[styles.companyBtnText, { color: colors.text }]}>ليبيانا</Text>
              </AppButton>

              <AppButton
                style={[
                  styles.companyBtn, 
                  { borderColor: selectedCompany === 'al_madar' ? '#2563eb' : colors.border }, 
                  selectedCompany === 'al_madar' && { backgroundColor: '#dbeafe20' }
                ]}
                onPress={handleSelectMadar}
                variant="outline"
                accessibilityLabel="اختيار المدار"
              >
                <Smartphone color="#2563eb" size={20} />
                <Text style={[styles.companyBtnText, { color: colors.text }]}>المدار</Text>
              </AppButton>
            </View>

            <Text style={[styles.modalLabel, { color: colors.text }]}>قيمة الكارت</Text>
            <View style={styles.valuesRow}>
              {VOUCHER_VALUES.map((v) => (
                <AppButton
                  key={v}
                  style={[
                    styles.valueBtn, 
                    { borderColor: selectedValue === v ? colors.primary : colors.border }, 
                    selectedValue === v && { backgroundColor: colors.primary }
                  ]}
                  onPress={handleSelectVoucherValue(v)}
                  variant="outline"
                  accessibilityLabel={`اختيار قيمة ${v} ${CURRENCY}`}
                >
                  <Text style={[styles.valueBtnText, { color: selectedValue === v ? '#fff' : colors.text }]}>
                    {v} {CURRENCY}
                  </Text>
                </AppButton>
              ))}
            </View>

            <Text style={[styles.modalLabel, { color: colors.text }]}>كود التعبئة</Text>
            <TextInput
                underlineColorAndroid="transparent"
              style={[styles.codeInput, { backgroundColor: colors.bg, color: colors.text, borderColor: colors.border }]}
              value={voucherCode}
              onChangeText={setVoucherCode}
              placeholder="أدخل كود الكارت"
              placeholderTextColor={colors.subtext}
              keyboardType="number-pad"
            />

            <Text style={[styles.modalNote, { color: colors.subtext }]}>
              سيتم مراجعة طلبك من قبل الأدمن وإضافة الرصيد عند الموافقة
            </Text>

            <AppButton
              style={[styles.submitBtn, { backgroundColor: colors.primary }, submitting && styles.submitBtnDisabled]}
              onPress={submitTopup}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.submitBtnText}>إرسال طلب الشحن</Text>
              )}
            </AppButton>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingTop: 50, paddingBottom: 16, paddingHorizontal: 16, borderBottomWidth: 1 },
  headerTitle: { fontFamily: 'Cairo-Bold', fontSize: 22 },
  body: { padding: 16, paddingBottom: 40 },
  customerCard: { borderRadius: 20, borderWidth: 1, padding: 24, marginBottom: 16, alignItems: 'center' },
  customerIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  customerTitle: { fontFamily: 'Cairo-Bold', fontSize: 19 },
  customerBalance: { fontFamily: 'Cairo-Bold', fontSize: 32, marginTop: 8 },
  customerHint: { fontFamily: 'Cairo-Regular', fontSize: 13, textAlign: 'center', lineHeight: 22, marginTop: 8 },
  customerAction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, paddingVertical: 14, marginBottom: 24 },
  balanceCard: { borderRadius: 20, padding: 22, marginBottom: 16, elevation: 3, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8 },
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  balanceLabel: { fontFamily: 'Cairo-Regular', fontSize: 14, color: 'rgba(255,255,255,0.9)' },
  balanceAmount: { fontFamily: 'Cairo-Bold', fontSize: 34, color: '#ffffff', marginBottom: 16 },
  blockedBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(239,68,68,0.35)', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 16 },
  blockedText: { fontFamily: 'Cairo-Medium', fontSize: 12, color: '#fff', flex: 1 },
  statsRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.2)' },
  statItem: { flex: 1, alignItems: 'center' },
  statDivider: { width: 1, height: 36, backgroundColor: 'rgba(255,255,255,0.2)' },
  statLabel: { fontFamily: 'Cairo-Regular', fontSize: 12, color: 'rgba(255,255,255,0.8)', marginTop: 4 },
  statValue: { fontFamily: 'Cairo-Bold', fontSize: 15, color: '#ffffff', marginTop: 2 },
  agentHintCard: { borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 10 },
  topupBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, paddingVertical: 14, marginBottom: 24 },
  topupBtnText: { fontFamily: 'Cairo-Bold', fontSize: 15, color: '#fff' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { fontFamily: 'Cairo-SemiBold', fontSize: 18, marginBottom: 12 },
  viewAllText: { fontFamily: 'Cairo-Medium', fontSize: 13 },
  emptyText: { fontFamily: 'Cairo-Regular', fontSize: 14, textAlign: 'center', paddingVertical: 30 },
  rechargeCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1 },
  rechargeIcon: { width: 40, height: 40, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  rechargeCompany: { fontFamily: 'Cairo-SemiBold', fontSize: 14 },
  rechargeCode: { fontFamily: 'Cairo-Regular', fontSize: 12, marginTop: 2 },
  rechargeDate: { fontFamily: 'Cairo-Regular', fontSize: 11, marginTop: 2 },
  rechargeStatusBadge: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  rechargeStatusText: { fontFamily: 'Cairo-Medium', fontSize: 11 },
  ledgerCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1 },
  ledgerIcon: { width: 38, height: 38, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  ledgerIconText: { fontFamily: 'Cairo-Bold', fontSize: 18 },
  ledgerType: { fontFamily: 'Cairo-SemiBold', fontSize: 14 },
  ledgerDate: { fontFamily: 'Cairo-Regular', fontSize: 12, marginTop: 2 },
  ledgerDesc: { fontFamily: 'Cairo-Regular', fontSize: 12, marginTop: 2 },
  ledgerAmount: { fontFamily: 'Cairo-Bold', fontSize: 15 },
  ledgerBalance: { fontFamily: 'Cairo-Regular', fontSize: 11, marginTop: 2 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modalContent: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 40 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { fontFamily: 'Cairo-Bold', fontSize: 20 },
  modalClose: { fontFamily: 'Cairo-Medium', fontSize: 14 },
  modalLabel: { fontFamily: 'Cairo-Medium', fontSize: 14, marginBottom: 10, marginTop: 8 },
  companyRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  companyBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, paddingVertical: 14, borderWidth: 2 },
  companyBtnText: { fontFamily: 'Cairo-SemiBold', fontSize: 15 },
  valuesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  valueBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 2 },
  valueBtnText: { fontFamily: 'Cairo-Medium', fontSize: 14 },
  codeInput: { borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14, fontFamily: 'Cairo-Regular', fontSize: 16, borderWidth: 1, marginBottom: 12 },
  modalNote: { fontFamily: 'Cairo-Regular', fontSize: 12, marginBottom: 16, textAlign: 'center' },
  submitBtn: { borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  submitBtnDisabled: { opacity: 0.6 },
  submitBtnText: { fontFamily: 'Cairo-Bold', fontSize: 16, color: '#fff' },
});
