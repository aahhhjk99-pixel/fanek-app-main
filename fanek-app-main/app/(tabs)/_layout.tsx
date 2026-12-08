import { Tabs, Redirect } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { ActivityIndicator, View } from 'react-native';
import { Home, ClipboardList, User, Wallet, LayoutDashboard, LifeBuoy } from 'lucide-react-native';
import { FanekTabBar } from '@/components/FanekTabBar';

export default function TabLayout() {
  const auth = useAuth();
  const theme = useTheme();

  const session = auth?.session;
  const profile = auth?.profile;
  const loading = auth?.loading;
  const colors = theme?.colors;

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
        case 'wallet-tab':
          return { title: 'المحفظة', icon: Wallet, show: true };
        case 'support-tab':
          return { title: 'الدعم', icon: LifeBuoy, show: true };
        case 'profile':
          return { title: 'حسابي', icon: User, show: true };
      }
    }
    return { title: '', icon: Home, show: false };
  };

  return (
    <Tabs
      tabBar={(props) => <FanekTabBar {...(props as any)} />}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors?.primary || '#2563eb',
        tabBarInactiveTintColor: colors?.subtext || '#6b7280',
        tabBarStyle: { backgroundColor: colors?.bg || '#0A0E17', borderTopWidth: 0, shadowOpacity: 0, elevation: 0 },
        sceneStyle: { paddingBottom: 96, backgroundColor: colors?.bg || '#0A0E17' },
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
