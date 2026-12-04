import { useCallback, useEffect, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme-context';

type NotificationRow = { id: string; title: string; body: string; created_at: string; read_at: string | null };
export default function NotificationsScreen() {
  const { colors } = useTheme();
  const [rows, setRows] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    const { data } = await supabase.from('notifications').select('id,title,body,created_at,read_at').eq('recipient_id', user.id).order('created_at', { ascending: false }).limit(100);
    setRows((data as NotificationRow[]) || []);
    await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('recipient_id', user.id).is('read_at', null);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  return <View style={[styles.container, { backgroundColor: colors.bg }]}><View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}><AppButton onPress={() => router.back()}><ChevronLeft color={colors.text} size={24} /></AppButton><Text style={[styles.title, { color: colors.text }]}>الإشعارات</Text><View style={{ width: 24 }} /></View><ScrollView contentContainerStyle={styles.body}>{loading ? <ActivityIndicator color={colors.primary} /> : rows.length === 0 ? <Text style={[styles.empty, { color: colors.subtext }]}>لا توجد إشعارات</Text> : rows.map((row) => <View key={row.id} style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}><Text style={[styles.cardTitle, { color: colors.text }]}>{row.title}</Text><Text style={[styles.cardBody, { color: colors.subtext }]}>{row.body}</Text><Text style={[styles.date, { color: colors.subtext }]}>{new Date(row.created_at).toLocaleString('ar-LY')}</Text></View>)}</ScrollView></View>;
}
const styles = StyleSheet.create({ container: { flex: 1 }, header: { paddingTop: 50, paddingBottom: 14, paddingHorizontal: 16, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, title: { fontFamily: 'Cairo-Bold', fontSize: 19 }, body: { padding: 16, gap: 10 }, card: { borderWidth: 1, borderRadius: 14, padding: 14 }, cardTitle: { fontFamily: 'Cairo-Bold', fontSize: 15, textAlign: 'right' }, cardBody: { fontFamily: 'Cairo-Regular', fontSize: 13, marginTop: 5, textAlign: 'right' }, date: { fontFamily: 'Cairo-Regular', fontSize: 11, marginTop: 8, textAlign: 'right' }, empty: { textAlign: 'center', marginTop: 40, fontFamily: 'Cairo-Regular' } });
