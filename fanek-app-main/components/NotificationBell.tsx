import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Bell } from 'lucide-react-native';
import { Text, View, StyleSheet } from 'react-native';
import { AppButton } from '@/components/AppButton';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme-context';

export default function NotificationBell() {
  const { colors } = useTheme();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let mounted = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    const loadUnread = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { count } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', user.id).is('read_at', null);
      if (mounted) setUnreadCount(count ?? 0);
      channel = supabase.channel(`notifications-${user.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${user.id}` }, loadUnread).subscribe();
    };
    loadUnread();
    return () => { mounted = false; if (channel) supabase.removeChannel(channel); };
  }, []);

  return (
    <AppButton accessibilityLabel="فتح الإشعارات" onPress={() => router.push('/notifications' as any)} style={styles.button}>
      <Bell color={colors.text} size={21} />
      {unreadCount > 0 && <View style={[styles.badge, { backgroundColor: colors.error }]}><Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text></View>}
    </AppButton>
  );
}

const styles = StyleSheet.create({
  button: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 0, right: 0, minWidth: 17, height: 17, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeText: { color: '#fff', fontSize: 10, fontFamily: 'Cairo-Bold' },
});
