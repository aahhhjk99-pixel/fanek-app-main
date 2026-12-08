import { useMemo, useRef, useState } from 'react';
import { Tabs, Redirect } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import {
  ActivityIndicator,
  View,
  Platform,
  StyleSheet,
  Animated,
  PanResponder,
} from 'react-native';
import { Home, ClipboardList, User, Wallet, LayoutDashboard, LifeBuoy } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

const TAB_HEIGHT_KEY = 'fanek.tab_bar_height';
const MIN_H = 58;
const MAX_H = 88;
const DEFAULT_H = 68;

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const auth = useAuth();
  const theme = useTheme();

  const session = auth?.session;
  const profile = auth?.profile;
  const loading = auth?.loading;
  const colors = theme?.colors;
  const liquidGlass = !!(theme as any)?.liquidGlass;

  const [barHeight, setBarHeight] = useState(DEFAULT_H);
  const heightRef = useRef(DEFAULT_H);
  const startH = useRef(DEFAULT_H);

  useMemo(() => {
    AsyncStorage.getItem(TAB_HEIGHT_KEY)
      .then((v) => {
        const n = Number(v);
        if (n >= MIN_H && n <= MAX_H) {
          heightRef.current = n;
          setBarHeight(n);
        }
      })
      .catch(() => {});
  }, []);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
      onPanResponderGrant: () => {
        startH.current = heightRef.current;
      },
      onPanResponderMove: (_, g) => {
        // سحب لأعلى يزيد الارتفاع
        const next = Math.min(MAX_H, Math.max(MIN_H, startH.current - g.dy * 0.35));
        heightRef.current = next;
        setBarHeight(next);
      },
      onPanResponderRelease: () => {
        AsyncStorage.setItem(TAB_HEIGHT_KEY, String(Math.round(heightRef.current))).catch(() => {});
      },
    })
  ).current;

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors?.bg || '#0A0E17' }}>
        <ActivityIndicator size="large" color={colors?.primary || '#2563eb'} />
      </View>
    );
  }

  if (!session) {
    return <Redirect href="/(auth)" />;
  }

  const role = (profile?.role || 'customer').toLowerCase();
  const ALL_TAB_NAMES = ['index', 'orders', 'wallet-tab', 'support-tab', 'profile'];

  const getTabConfig = (name: string) => {
    if (role === 'technician') {
      switch (name) {
        case 'index':
          return { title: 'الرئيسية', icon: Home, show: true };
        case 'orders':
          return { title: 'الطلبات', icon: ClipboardList, show: true };
        case 'wallet-tab':
          return { title: 'المحفظة', icon: Wallet, show: true };
        case 'support-tab':
          return { title: 'الدعم', icon: LifeBuoy, show: true };
        case 'profile':
          return { title: 'حسابي', icon: User, show: true };
      }
    } else if (role === 'admin') {
      switch (name) {
        case 'index':
          return { title: 'لوحة التحكم', icon: LayoutDashboard, show: true };
        case 'orders':
          return { title: 'الطلبات', icon: ClipboardList, show: true };
        case 'support-tab':
          return { title: 'الدعم', icon: LifeBuoy, show: true };
        case 'profile':
          return { title: 'حسابي', icon: User, show: true };
      }
    } else if (role === 'agent') {
      switch (name) {
        case 'index':
          return { title: 'الرئيسية', icon: Home, show: true };
        case 'support-tab':
          return { title: 'الدعم', icon: LifeBuoy, show: true };
        case 'profile':
          return { title: 'حسابي', icon: User, show: true };
      }
    } else {
      switch (name) {
        case 'index':
          return { title: 'الرئيسية', icon: Home, show: true };
        case 'orders':
          return { title: 'طلباتي', icon: ClipboardList, show: true };
        case 'support-tab':
          return { title: 'الدعم', icon: LifeBuoy, show: true };
        case 'profile':
          return { title: 'حسابي', icon: User, show: true };
      }
    }
    return { title: '', icon: Home, show: false };
  };

  const bottomPad = Math.max(insets.bottom, 8);
  const totalH = barHeight + bottomPad;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors?.primary || '#2563eb',
        tabBarInactiveTintColor: colors?.subtext || '#6b7280',
        tabBarLabelStyle: {
          fontFamily: 'Cairo-Medium',
          fontSize: 11,
          marginBottom: 2,
        },
        tabBarStyle: {
          position: 'absolute',
          left: 14,
          right: 14,
          bottom: Math.max(insets.bottom, 10),
          height: barHeight,
          borderRadius: 22,
          backgroundColor: liquidGlass ? 'rgba(19, 27, 46, 0.72)' : (colors?.tabBarBg || '#131B2E'),
          borderTopWidth: 0,
          borderWidth: 1,
          borderColor: colors?.border || '#1E293B',
          paddingBottom: 6,
          paddingTop: 6,
          elevation: 12,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.18,
          shadowRadius: 12,
        },
        tabBarBackground: () => (
          <View style={StyleSheet.absoluteFill} {...pan.panHandlers}>
            {/* مقبض السحب لتعديل الارتفاع */}
            <View style={styles.dragHandle}>
              <View style={[styles.dragPill, { backgroundColor: colors?.border || '#64748b' }]} />
            </View>
          </View>
        ),
        sceneContainerStyle: {
          paddingBottom: totalH + 12,
        },
      }}
    >
      {ALL_TAB_NAMES.map((name) => {
        const config = getTabConfig(name);
        const IconComponent = config.icon;
        if (!config.show) {
          return <Tabs.Screen key={name} name={name} options={{ href: null }} />;
        }
        return (
          <Tabs.Screen
            key={name}
            name={name}
            options={{
              title: config.title,
              tabBarIcon: ({ color, size }) => <IconComponent color={color} size={size} />,
            }}
          />
        );
      })}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  dragHandle: {
    position: 'absolute',
    top: 4,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 10,
  },
  dragPill: {
    width: 36,
    height: 4,
    borderRadius: 2,
    opacity: 0.7,
  },
});
