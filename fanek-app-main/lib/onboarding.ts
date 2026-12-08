import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'fanek.onboarding_done_v1';

export async function isOnboardingDone(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY)) === '1';
  } catch {
    return true;
  }
}

export async function markOnboardingDone(): Promise<void> {
  await AsyncStorage.setItem(KEY, '1').catch(() => {});
}

export async function resetOnboarding(): Promise<void> {
  await AsyncStorage.removeItem(KEY).catch(() => {});
}
