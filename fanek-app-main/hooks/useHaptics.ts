import { useCallback } from 'react';
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';

const HAPTICS_KEY = 'fanek-haptics-enabled';

let hapticsEnabledCache: boolean | null = null;

export async function loadHapticsPreference(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(HAPTICS_KEY);
    hapticsEnabledCache = v !== '0';
    return hapticsEnabledCache;
  } catch {
    hapticsEnabledCache = true;
    return true;
  }
}

export async function setHapticsEnabled(enabled: boolean): Promise<void> {
  hapticsEnabledCache = enabled;
  try {
    await AsyncStorage.setItem(HAPTICS_KEY, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

function canVibrate(): boolean {
  if (Platform.OS === 'web') return false;
  if (hapticsEnabledCache === false) return false;
  return true;
}

/**
 * Light impact for ordinary taps (buttons, chips, tabs).
 */
export function hapticLight() {
  if (!canVibrate()) return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/**
 * Medium impact for confirmations and important actions.
 */
export function hapticMedium() {
  if (!canVibrate()) return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}

/**
 * Success notification (order completed, payment ok, etc.).
 */
export function hapticSuccess() {
  if (!canVibrate()) return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

/**
 * Warning / error feedback.
 */
export function hapticError() {
  if (!canVibrate()) return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
}

/**
 * Selection change (toggle, segment, filter).
 */
export function hapticSelection() {
  if (!canVibrate()) return;
  Haptics.selectionAsync().catch(() => {});
}

/**
 * Hook for components that need stable haptic callbacks.
 */
export function useHaptics() {
  const light = useCallback(() => hapticLight(), []);
  const medium = useCallback(() => hapticMedium(), []);
  const success = useCallback(() => hapticSuccess(), []);
  const error = useCallback(() => hapticError(), []);
  const selection = useCallback(() => hapticSelection(), []);

  return { light, medium, success, error, selection };
}

// Warm cache on module load (non-blocking)
loadHapticsPreference().catch(() => {});
