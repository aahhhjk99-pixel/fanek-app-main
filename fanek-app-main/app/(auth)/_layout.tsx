import { Stack } from 'expo-router';

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'fade',
        animationDuration: 320,
        contentStyle: { backgroundColor: '#0A0E17' },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="login" />
      <Stack.Screen name="customer-signup" />
      <Stack.Screen name="technician-signup" />
      <Stack.Screen name="forgot-password" />
    </Stack>
  );
}
