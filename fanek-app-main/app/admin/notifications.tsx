import { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TextInput, ScrollView, Alert, ActivityIndicator, Platform
} from 'react-native';
import { AppButton } from '@/components/AppButton';
import { router } from 'expo-router';
import { ChevronLeft, Send, Bell, Trash2 } from 'lucide-react-native';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { buildPushForRoles, sendExpoPushAsync, PUSH_CHANNELS } from '@/lib/notifications';

interface NotificationRecord {
  id: string;
  title: string;
  body: string;
  target_type: 'all' | 'customers' | 'technicians';
  created_at: string;
}

export default function AdminNotificationsScreen() {
  const { colors } = useTheme();
  const { profile } = useAuth();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetType, setTargetType] = useState<'all' | 'customers' | 'technicians'>('all');
  const [sending, setSending] = useState(false);
  const [history, setHistory] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchHistory = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setHistory(data || []);
    } catch (e: any) {
      console.error('Fetch error:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  const showAlert = (titleMsg: string, bodyMsg: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.alert(`${titleMsg}: ${bodyMsg}`);
    } else {
      Alert.alert(titleMsg, bodyMsg);
    }
  };

  const handleSend = async () => {
    if (!title.trim() || !body.trim()) {
      showAlert('تنبيه', 'يرجى كتابة عنوان الإشعار ونص الرسالة');
      return;
    }

    setSending(true);
    try {
      const t = title.trim();
      const b = body.trim();

      // 1) جلب المستلمين حسب الدور
      let recipientsQuery = supabase.from('profiles').select('id, push_token, role');
      if (targetType === 'customers') recipientsQuery = recipientsQuery.eq('role', 'customer');
      else if (targetType === 'technicians') recipientsQuery = recipientsQuery.eq('role', 'technician');
      else recipientsQuery = recipientsQuery.in('role', ['customer', 'technician']);

      const { data: recipients, error: recErr } = await recipientsQuery;
      if (recErr) throw recErr;

      const rows = (recipients || []).map((r) => ({
        title: t,
        body: b,
        target_type: targetType,
        recipient_id: r.id,
        type: 'admin',
        data: { screen: 'notifications', source: 'admin_broadcast' },
        created_by: profile?.id || null,
      }));

      // 2) حفظ إشعار لكل مستلم (يظهر في شاشة الإشعارات)
      if (rows.length > 0) {
        const { error: insErr } = await supabase.from('notifications').insert(rows);
        if (insErr) {
          // مسار قديم: صف واحد بـ target_type إن اختلفت البنية
          const { error } = await supabase.from('notifications').insert({
            title: t,
            body: b,
            target_type: targetType,
            type: 'admin',
            data: { screen: 'notifications', source: 'admin_broadcast' },
            created_by: profile?.id || null,
          });
          if (error) throw error;
        }
      } else {
        await supabase.from('notifications').insert({
          title: t,
          body: b,
          target_type: targetType,
          type: 'admin',
          data: { screen: 'notifications', source: 'admin_broadcast' },
          created_by: profile?.id || null,
        });
      }

      // 3) Push حقيقي عبر Expo
      const messages = await buildPushForRoles({
        title: t,
        body: b,
        target: targetType,
        channelId: PUSH_CHANNELS.admin,
        data: { type: 'admin' },
      });
      const recipientIds = (recipients || []).map((recipient) => recipient.id);
      let webSubscriptionQuery = supabase
        .from('web_push_subscriptions')
        .select('id', { count: 'exact', head: true });
      if (recipientIds.length > 0) {
        webSubscriptionQuery = webSubscriptionQuery.in('user_id', recipientIds);
      }
      const { count: webSubscriptionCount } = await webSubscriptionQuery;
      let pushNote = '';
      if (messages.length > 0) {
        const pushResult = await sendExpoPushAsync(messages);
        pushNote = pushResult.ok
          ? ` وتم إرسال Push إلى ${messages.length} جهازاً.`
          : ' وحُفظ في التطبيق لكن فشل جزء من إرسال Push.';
      }
      if (webSubscriptionCount && webSubscriptionCount > 0) {
        pushNote += ` وسيتم إرسال إشعار الشاشة إلى ${webSubscriptionCount} اشتراك Web Push.`;
      } else if (messages.length === 0) {
        pushNote = ' (لا يوجد جهاز Android مسجّل ولا اشتراك Web Push لهذا الجمهور).';
      }

      showAlert('نجاح', `تم حفظ الإشعار.${pushNote}`);
      setTitle('');
      setBody('');
      await fetchHistory();
    } catch (err: any) {
      showAlert('خطأ', err.message || 'حدث خطأ أثناء الإرسال');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const { error } = await supabase
        .from('notifications')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setHistory((prev) => prev.filter((item) => item.id !== id));
    } catch (err: any) {
      showAlert('خطأ', 'فشل حذف الإشعار');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.headerTitle, { color: colors.text }]}>إدارة الإشعارات</Text>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <Text style={[styles.label, { color: colors.text }]}>الجمهور المستهدف</Text>
          <View style={styles.targetRow}>
            {[
              { id: 'all', label: 'الجميع' },
              { id: 'customers', label: 'الزبائن' },
              { id: 'technicians', label: 'الفنيين' },
            ].map((item) => (
              <AppButton
                key={item.id}
                style={[
                  styles.targetBtn,
                  { borderColor: colors.border },
                  targetType === item.id && { backgroundColor: colors.primary, borderColor: colors.primary },
                ]}
                onPress={() => setTargetType(item.id as any)}
              >
                <Text
                  style={[
                    styles.targetBtnText,
                    { color: colors.text },
                    targetType === item.id && { color: '#fff' },
                  ]}
                >
                  {item.label}
                </Text>
              </AppButton>
            ))}
          </View>

          <Text style={[styles.label, { color: colors.text }]}>عنوان الإشعار</Text>
          <TextInput
                underlineColorAndroid="transparent"
            style={[styles.input, { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text }]}
            placeholder="أدخل عنوان الإشعار..."
            placeholderTextColor={colors.subtext}
            value={title}
            onChangeText={setTitle}
          />

          <Text style={[styles.label, { color: colors.text }]}>نص الرسالة</Text>
          <TextInput
                underlineColorAndroid="transparent"
            style={[styles.input, styles.textArea, { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text }]}
            placeholder="اكتب نص الإشعار هنا..."
            placeholderTextColor={colors.subtext}
            multiline
            numberOfLines={4}
            value={body}
            onChangeText={setBody}
          />

          <AppButton
            style={[styles.sendBtn, { backgroundColor: colors.primary }]}
            onPress={handleSend}
            disabled={sending}
          >
            {sending ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Send color="#fff" size={18} />
                <Text style={styles.sendBtnText}>إرسال الإشعار الآن</Text>
              </>
            )}
          </AppButton>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.text }]}>سجل الإشعارات المرسلة</Text>
        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 20 }} />
        ) : history.length === 0 ? (
          <Text style={{ color: colors.subtext, textAlign: 'center', marginTop: 20 }}>
            لا توجد إشعارات مرسلة سابقة
          </Text>
        ) : (
          history.map((item) => (
            <View key={item.id} style={[styles.historyCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
              <View style={styles.historyHeader}>
                <View style={styles.historyTitleRow}>
                  <Bell color={colors.primary} size={18} />
                  <Text style={[styles.historyTitle, { color: colors.text }]}>{item.title}</Text>
                </View>
                <AppButton
                  onPress={() => handleDelete(item.id)}
                  style={styles.deleteBtn}
                  disabled={deletingId === item.id}
                >
                  {deletingId === item.id ? (
                    <ActivityIndicator size="small" color="#ef4444" />
                  ) : (
                    <Trash2 color="#ef4444" size={18} />
                  )}
                </AppButton>
              </View>
              <Text style={[styles.historyBody, { color: colors.subtext }]}>{item.body}</Text>
              <Text style={[styles.historyMeta, { color: colors.subtext }]}>
                المستهدفين: {item.target_type === 'all' ? 'الجميع' : item.target_type === 'customers' ? 'الزبائن' : 'الفنيين'}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingTop: 50, paddingBottom: 16, paddingHorizontal: 16, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { padding: 4 },
  headerTitle: { fontFamily: 'Cairo-Bold', fontSize: 18 },
  body: { padding: 16, paddingBottom: 40 },
  card: { padding: 16, borderRadius: 14, borderWidth: 1, marginBottom: 24 },
  label: { fontFamily: 'Cairo-SemiBold', fontSize: 14, marginBottom: 8, marginTop: 10 },
  targetRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  targetBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
  targetBtnText: { fontFamily: 'Cairo-Medium', fontSize: 13 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, fontFamily: 'Cairo-Regular', fontSize: 14 },
  textArea: { height: 100, textAlignVertical: 'top' },
  sendBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 14, borderRadius: 10, marginTop: 20 },
  sendBtnText: { color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 15 },
  sectionTitle: { fontFamily: 'Cairo-SemiBold', fontSize: 18, marginBottom: 12 },
  historyCard: { padding: 14, borderRadius: 12, borderWidth: 1, marginBottom: 10 },
  historyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  historyTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  deleteBtn: { padding: 6 },
  historyTitle: { fontFamily: 'Cairo-Bold', fontSize: 15 },
  historyBody: { fontFamily: 'Cairo-Regular', fontSize: 13, marginBottom: 6 },
  historyMeta: { fontFamily: 'Cairo-Regular', fontSize: 11 },
});
