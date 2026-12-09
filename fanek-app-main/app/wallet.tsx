import { useState, useEffect, useCallback } from 'react';
import { router } from 'expo-router';
import { View, Text, StyleSheet, TextInput, Modal } from 'react-native';
import { ChevronLeft, Wallet as WalletIcon, TrendingUp, Receipt, AlertCircle, Smartphone, Send, X } from 'lucide-react-native';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { AppButton } from '@/components/AppButton';
import { supabase } from '@/lib/supabase';
import { formatCurrency } from '@/lib/format';
import type { Wallet } from '@/types/database';
import type { RechargeCompany } from '@/types/database';

export default function WalletScreen() {
  const { profile } = useAuth();
  const { colors } = useTheme();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [loading, setLoading] = useState(true);
  const [showRecharge, setShowRecharge] = useState(false);
  const [company, setCompany] = useState<RechargeCompany>('libyana');
  const [voucherValue, setVoucherValue] = useState('');
  const [voucherCode, setVoucherCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [agentTopupCode, setAgentTopupCode] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [notification, setNotification] = useState<{ title: string; body: string } | null>(null);

  const loadWallet = useCallback(async () => {
    if (!profile) return;
    const { data } = await supabase.from('wallets').select('*').eq('technician_id', profile.id).maybeSingle();
    setWallet(data as Wallet | null);
    setLoading(false);
  }, [profile]);

  useEffect(() => { loadWallet(); }, [loadWallet]);

  useEffect(() => {
    if (!profile) return;
    const channel = supabase.channel(`wallet-${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wallets', filter: `technician_id=eq.${profile.id}` }, loadWallet)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile, loadWallet]);

  useEffect(() => {
    if (!profile) return;
    const loadNotifications = async () => {
      const { data } = await supabase.from('notifications').select('title, body')
        .eq('recipient_id', profile.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (data) setNotification(data);
    };
    loadNotifications();
    const channel = supabase.channel(`wallet-notifications-${profile.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${profile.id}` }, (payload) => {
        const next = payload.new as { title: string; body: string };
        setNotification({ title: next.title, body: next.body });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile]);

  const submitRecharge = async () => {
    if (!profile) return;
    const amount = Number(voucherValue);
    if (!Number.isFinite(amount) || amount <= 0 || !voucherCode.trim()) {
      setMessage('أدخل قيمة صحيحة وكود التعبئة');
      return;
    }
    setSubmitting(true);
    setMessage('');
    try {
      const { error } = await supabase.from('recharge_requests').insert({
        technician_id: profile.id,
        company,
        voucher_value: amount,
        voucher_code: voucherCode.trim(),
        status: 'pending',
      });
      if (error) throw error;
      setVoucherValue('');
      setVoucherCode('');
      setShowRecharge(false);
      setMessage('تم إرسال طلب التعبئة للمراجعة');
    } catch {
      setMessage('تعذر إرسال طلب التعبئة. تحقق من البيانات والاتصال ثم حاول مجدداً.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBack = () => router.back();
  const handleOpenLedger = () => router.push('/ledger' as any);
  const handleOpenRecharge = () => setShowRecharge(true);
  const handleCloseRecharge = () => setShowRecharge(false);
  const handleSelectLibyana = () => setCompany('libyana');
  const handleSelectMadar = () => setCompany('al_madar');
  const handleSubmitRecharge = () => submitRecharge();

  const generateAgentCode = async () => {
    if (!profile) return;
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    try {
      const { error } = await supabase.from('profiles').update({
        agent_topup_code: code,
        agent_topup_code_expires: expires,
      } as any).eq('id', profile.id);
      if (error) {
        // جدول بدون أعمدة: نعرض الرمز محلياً فقط
        setAgentTopupCode(code);
        setMessage('رمز الشحن (صالح 15 دقيقة). أظهره للوكيل: ' + code);
        return;
      }
      setAgentTopupCode(code);
      setMessage('أظهر هذا الرمز للوكيل خلال 15 دقيقة');
    } catch {
      setAgentTopupCode(code);
      setMessage('رمز الشحن: ' + code);
    }
  };



  // قراءة الرصيد الفعلي وحالة التوقف
  const effectiveBalance = wallet?.balance ?? 0;
  const isBlocked = effectiveBalance <= 0;

  if (profile?.role !== 'technician') {
    return (
      <View style={[styles.container, { backgroundColor: colors.bg, justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
        <Text style={[styles.message, { color: colors.subtext, textAlign: 'center' }]}>هذه المحفظة متاحة للفنيين فقط.</Text>
        <AppButton onPress={() => router.replace('/(tabs)' as any)} style={{ marginTop: 16 }}><Text style={{ color: colors.primary, fontFamily: 'Cairo-Bold' }}>العودة</Text></AppButton>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={handleBack} style={styles.backBtn} variant="outline" accessibilityLabel="رجوع">
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.headerTitle, { color: colors.text }]}>المحفظة</Text>
        <View style={{ width: 28 }} />
      </View>

      <View style={styles.body}>
        <View style={[styles.balanceCard, { backgroundColor: colors.walletCardBg }]}>
          <View style={styles.balanceRow}>
            <WalletIcon color="rgba(255,255,255,0.8)" size={24} />
            <Text style={styles.balanceLabel}>الرصيد الحالي</Text>
          </View>
          <Text style={[styles.balanceAmount, { color: colors.walletCardText }]}>{formatCurrency(effectiveBalance)}</Text>
          {(wallet as any)?.held_balance > 0 && (
            <Text style={{ color: 'rgba(255,255,255,0.75)', fontFamily: 'Cairo-Regular', fontSize: 12, marginBottom: 8, textAlign: 'right' }}>
              محجوز لضمان فنّيك: {formatCurrency((wallet as any).held_balance)}
            </Text>
          )}
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <TrendingUp color="rgba(255,255,255,0.7)" size={16} />
              <Text style={styles.statLabel}>إجمالي الأرباح</Text>
              <Text style={styles.statValue}>{formatCurrency(wallet?.total_earnings ?? 0)}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Receipt color="rgba(255,255,255,0.7)" size={16} />
              <Text style={styles.statLabel}>إجمالي العمولات</Text>
              <Text style={styles.statValue}>{formatCurrency(wallet?.total_commission ?? 0)}</Text>
            </View>
          </View>
        </View>

        {isBlocked && (
          <View style={[styles.blockedBanner, { backgroundColor: colors.blockedBg, borderColor: colors.blockedBorder }]}>
            <AlertCircle color={colors.error} size={20} />
            <Text style={[styles.blockedText, { color: colors.error }]}>
              رصيدك الحالي غير كافٍ واستقبال الطلبات متوقف. يرجى التواصل مع إدارة التطبيق لشحن الرصيد.
            </Text>
          </View>
        )}

        <AppButton style={[styles.ledgerBtn, { backgroundColor: colors.cardBg, borderColor: colors.border }]} onPress={handleOpenLedger} variant="outline" accessibilityLabel="عرض السجل المالي الكامل">
          <Receipt color={colors.primary} size={22} />
          <Text style={[styles.ledgerBtnText, { color: colors.text }]}>عرض السجل المالي الكامل</Text>
        </AppButton>

        <AppButton style={[styles.rechargeBtn, { backgroundColor: colors.primary }]} onPress={handleOpenRecharge} variant="primary" accessibilityLabel="إرسال طلب تعبئة">
          <Send color="#fff" size={18} />
          <Text style={styles.rechargeBtnText}>إرسال طلب تعبئة (مدار / ليبيانا)</Text>
        </AppButton>

        <View style={[styles.agentBox, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <Text style={[styles.agentTitle, { color: colors.text }]}>شحن عبر وكيل فنّيك</Text>
          <Text style={[styles.agentHint, { color: colors.subtext }]}>
            اطلب رمزاً وأظهره للوكيل مع رقم هاتفك. الوكيل يشحن محفظتك بعد التأكد من الرمز.
          </Text>
          {agentTopupCode ? (
            <Text style={[styles.agentCode, { color: colors.primary }]}>{agentTopupCode}</Text>
          ) : null}
          <AppButton style={[styles.rechargeBtn, { backgroundColor: colors.primaryLight, marginTop: 8 }]} onPress={generateAgentCode}>
            <Text style={[styles.rechargeBtnText, { color: colors.primary }]}>
              {agentTopupCode ? 'تجديد الرمز' : 'إنشاء رمز للوكيل'}
            </Text>
          </AppButton>
        </View>


        {message ? <Text style={[styles.message, { color: colors.primary }]}>{message}</Text> : null}
        {notification ? (
          <View style={[styles.notification, { backgroundColor: colors.primaryLight, borderColor: colors.primary }]}> 
            <Text style={[styles.notificationTitle, { color: colors.text }]}>{notification.title}</Text>
            <Text style={[styles.notificationBody, { color: colors.subtext }]}>{notification.body}</Text>
          </View>
        ) : null}

        {loading && <Text style={[styles.loadingText, { color: colors.subtext }]}>جاري التحميل...</Text>}
      </View>

      <Modal visible={showRecharge} transparent animationType="slide" onRequestClose={handleCloseRecharge}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modal, { backgroundColor: colors.cardBg }]}> 
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>طلب تعبئة الرصيد</Text>
              <AppButton onPress={handleCloseRecharge} variant="outline" accessibilityLabel="إغلاق نافذة التعبئة"><X color={colors.text} size={22} /></AppButton>
            </View>
            <View style={styles.companyRow}>
              {(['libyana', 'al_madar'] as RechargeCompany[]).map((item) => (
                <AppButton key={item} onPress={item === 'libyana' ? handleSelectLibyana : handleSelectMadar} style={[styles.companyBtn, { borderColor: colors.border }, company === item && { backgroundColor: colors.primary, borderColor: colors.primary }]} variant="outline" accessibilityLabel={item === 'libyana' ? 'اختيار ليبيانا' : 'اختيار المدار'}>
                  <Smartphone color={company === item ? '#fff' : colors.primary} size={16} />
                  <Text style={{ color: company === item ? '#fff' : colors.text, fontFamily: 'Cairo-Medium' }}>{item === 'libyana' ? 'ليبيانا' : 'المدار'}</Text>
                </AppButton>
              ))}
            </View>
            <TextInput
                underlineColorAndroid="transparent" style={[styles.rechargeInput, { color: colors.text, borderColor: colors.border }]} value={voucherValue} onChangeText={setVoucherValue} placeholder="قيمة الكرت" placeholderTextColor={colors.subtext} keyboardType="decimal-pad" />
            <TextInput
                underlineColorAndroid="transparent" style={[styles.rechargeInput, { color: colors.text, borderColor: colors.border }]} value={voucherCode} onChangeText={setVoucherCode} placeholder="كود التعبئة" placeholderTextColor={colors.subtext} keyboardType="number-pad" />
            <AppButton onPress={handleSubmitRecharge} loading={submitting} style={[styles.submitRecharge, { backgroundColor: colors.primary }, submitting && { opacity: 0.65 }]} variant="primary" accessibilityLabel="إرسال طلب التعبئة للمراجعة">
              <><Send color="#fff" size={17} /><Text style={styles.rechargeBtnText}>إرسال للمراجعة</Text></>
            </AppButton>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingTop: 50, paddingBottom: 16, paddingHorizontal: 16, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { width: 44, height: 44 },
  headerTitle: { fontFamily: 'Cairo-Bold', fontSize: 20 },
  body: { padding: 16 },
  balanceCard: { borderRadius: 20, padding: 24, marginBottom: 16 },
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  balanceLabel: { fontFamily: 'Cairo-Regular', fontSize: 14, color: 'rgba(255,255,255,0.8)' },
  balanceAmount: { fontFamily: 'Cairo-Bold', fontSize: 36, marginBottom: 16 },
  statsRow: { flexDirection: 'row', alignItems: 'center' },
  statItem: { flex: 1, alignItems: 'center' },
  statDivider: { width: 1, height: 40, backgroundColor: 'rgba(255,255,255,0.2)' },
  statLabel: { fontFamily: 'Cairo-Regular', fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 4 },
  statValue: { fontFamily: 'Cairo-Bold', fontSize: 16, color: '#fff', marginTop: 4 },
  blockedBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1 },
  blockedText: { flex: 1, fontFamily: 'Cairo-Medium', fontSize: 13, lineHeight: 18 },
  ledgerBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, padding: 16, borderWidth: 1 },
  ledgerBtnText: { fontFamily: 'Cairo-Medium', fontSize: 15 },
  loadingText: { fontFamily: 'Cairo-Regular', fontSize: 14, textAlign: 'center', marginTop: 20 },
  agentBox: { borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 14 },
  agentTitle: { fontFamily: 'Cairo-Bold', fontSize: 15, textAlign: 'right' },
  agentHint: { fontFamily: 'Cairo-Regular', fontSize: 12, textAlign: 'right', marginTop: 6, lineHeight: 20 },
  agentCode: { fontFamily: 'Cairo-Bold', fontSize: 28, textAlign: 'center', marginTop: 12, letterSpacing: 4 },
  rechargeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, padding: 15, marginTop: 12 },
  rechargeBtnText: { color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 14 },
  message: { fontFamily: 'Cairo-Medium', textAlign: 'center', marginTop: 12 },
  modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  modal: { padding: 20, borderTopLeftRadius: 22, borderTopRightRadius: 22, gap: 12 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { fontFamily: 'Cairo-Bold', fontSize: 18 },
  companyRow: { flexDirection: 'row', gap: 8 },
  companyBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderRadius: 10, padding: 11 },
  rechargeInput: { borderWidth: 1, borderRadius: 10, padding: 12, fontFamily: 'Cairo-Regular', textAlign: 'right' },
  submitRecharge: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, padding: 14 },
  notification: { borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 12 },
  notificationTitle: { fontFamily: 'Cairo-Bold', fontSize: 14 },
  notificationBody: { fontFamily: 'Cairo-Regular', fontSize: 13, marginTop: 3 },
});
