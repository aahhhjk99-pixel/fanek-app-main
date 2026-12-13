import { useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Bell } from 'lucide-react-native';
import { Text, View, StyleSheet } from 'react-native';
import { AppButton } from '@/components/AppButton';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme-context';

export default function NotificationBell() {
  const { colors } = useTheme();
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnread = useCallback(async (userId: string, targetType: string | null, mounted: () => boolean) => {
    const audienceFilter = targetType
      ? `recipient_id.eq.${userId},and(recipient_id.is.null,target_type.eq.${targetType})`
      : `recipient_id.eq.${userId}`;
    const { count } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .or(audienceFilter)
      .is('read_at', null);
    if (mounted()) setUnreadCount(count ?? 0);
  }, []);

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    const setup = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active || !user) return;
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
      const targetType = profile?.role === 'technician' ? 'technicians' : profile?.role === 'customer' ? 'customers' : null;
      const isMounted = () => active;
      await refreshUnread(user.id, targetType, isMounted);
      if (!active) return;
      const pollTimer = setInterval(() => {
        void refreshUnread(user.id, targetType, isMounted);
      }, 3000);
      channel = supabase.channel(`notifications-bell-${user.id}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, () => { void refreshUnread(user.id, targetType, isMounted); })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'notifications' }, () => { void refreshUnread(user.id, targetType, isMounted); })
        .subscribe();
      return () => clearInterval(pollTimer);
    };
    let stopPolling: (() => void) | undefined;
    void setup().then((cleanup) => { stopPolling = cleanup; });
    return () => { active = false; stopPolling?.(); if (channel) void supabase.removeChannel(channel); };
  }, [refreshUnread]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const loadUnread = async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!active || !user) return;
        const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
        const targetType = profile?.role === 'technician' ? 'technicians' : profile?.role === 'customer' ? 'customers' : null;
        await refreshUnread(user.id, targetType, () => active);
      };
      void loadUnread();
      return () => { active = false; };
    }, [refreshUnread]),
  );

  const label =
    unreadCount > 0
      ? `الإشعارات، ${unreadCount > 99 ? 'أكثر من 99' : unreadCount} غير مقروء`
      : 'الإشعارات، لا يوجد جديد';

  return (
    <AppButton size="icon"
      accessibilityLabel={label}
      onPress={() => router.push('/notifications' as any)}
      variant="secondary"
      style={[styles.button, { backgroundColor: colors.inputBg, borderColor: colors.border }]}
      haptic="light"
    >
      <Bell color={colors.text} size={26} />
      {unreadCount > 0 ? (
        <View
          style={[styles.badge, { backgroundColor: colors.error }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
        </View>
      ) : null}
    </AppButton>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 0 },
  badge: { position: 'absolute', top: 0, right: 0, minWidth: 17, height: 17, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeText: { color: '#fff', fontSize: 10, fontFamily: 'Cairo-Bold' },
});
