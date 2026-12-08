import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'fanek.haptics_enabled';
let enabled = true;

export async function loadHapticsPref() {
  try {
    const v = await AsyncStorage.getItem(KEY);
    if (v === '0') enabled = false;
    if (v === '1') enabled = true;
  } catch {}
  return enabled;
}

export async function setHapticsEnabled(value: boolean) {
  enabled = value;
  await AsyncStorage.setItem(KEY, value ? '1' : '0').catch(() => {});
}

export function isHapticsEnabled() {
  return enabled;
}

async function impact(style: 'light' | 'medium' | 'success' = 'light') {
  if (!enabled || Platform.OS === 'web') return;
  try {
    const Haptics = require('expo-haptics');
    if (style === 'success' && Haptics.notificationAsync) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else if (Haptics.impactAsync) {
      const s =
        style === 'medium'
          ? Haptics.ImpactFeedbackStyle.Medium
          : Haptics.ImpactFeedbackStyle.Light;
      await Haptics.impactAsync(s);
    }
  } catch {
    // المكتبة غير مثبتة — تجاهل بهدوء
  }
}

export const haptics = {
  light: () => impact('light'),
  medium: () => impact('medium'),
  success: () => impact('success'),
};
