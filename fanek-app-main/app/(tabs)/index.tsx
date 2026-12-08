import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import CustomerHome from '@/components/CustomerHome';
import TechnicianHome from '@/components/TechnicianHome';
import AdminHome from '@/components/AdminHome';
import AgentHome from '@/components/AgentHome';
import { OnboardingTour } from '@/components/OnboardingTour';
import { View, ActivityIndicator, StyleSheet, StatusBar } from 'react-native';

export default function HomeScreen() {
  const { profile, loading } = useAuth();
  const { colors, mode } = useTheme();

  if (loading || !profile) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.bg }]}>
        <StatusBar
          barStyle={mode === 'dark' ? 'light-content' : 'dark-content'}
          backgroundColor={colors.bg}
        />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  let Home: React.ReactNode = <CustomerHome />;
  switch (profile.role) {
    case 'customer':
      Home = <CustomerHome />;
      break;
    case 'technician':
      Home = <TechnicianHome />;
      break;
    case 'admin':
      Home = <AdminHome />;
      break;
    case 'agent':
      Home = <AgentHome />;
      break;
    default:
      Home = <CustomerHome />;
  }

  return (
    <>
      <OnboardingTour />
      {Home}
    </>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
