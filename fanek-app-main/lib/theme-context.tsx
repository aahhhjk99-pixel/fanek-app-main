import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { F } from '@/lib/fanek-theme';
import { hapticSelection } from '@/hooks/useHaptics';

export type ThemeMode = 'light' | 'dark';

interface ThemeColors {
  bg: string;
  cardBg: string;
  headerBg: string;
  text: string;
  subtext: string;
  border: string;
  inputBg: string;
  inputBorder: string;
  primary: string;
  primaryLight: string;
  primaryDark: string;
  accent: string;
  success: string;
  warning: string;
  error: string;
  shadow: string;
  shadowOpacity: number;
  tabBarBg: string;
  tabBarBorder: string;
  chipBg: string;
  chipActiveBg: string;
  chipActiveText: string;
  chipText: string;
  iconBg: string;
  promoBg: string;
  promoBorder: string;
  promoText: string;
  promoTitle: string;
  walletCardBg: string;
  walletCardText: string;
  blockedBg: string;
  blockedBorder: string;
  statusDot: string;
}

const lightColors: ThemeColors = {
  bg: '#F8FAFC',
  cardBg: '#FFFFFF',
  headerBg: '#FFFFFF',
  text: '#0A0E17',
  subtext: '#475569',
  border: '#E2E8F0',
  inputBg: '#F1F5F9',
  inputBorder: '#CBD5E1',
  primary: F.blue,
  primaryLight: '#E0F2FE',
  primaryDark: '#1D4ED8',
  accent: F.gold,
  success: '#16a34a',
  warning: '#f59e0b',
  error: '#ef4444',
  shadow: '#000',
  shadowOpacity: 0.08,
  tabBarBg: '#ffffff',
  tabBarBorder: '#e5e7eb',
  chipBg: '#ffffff',
  chipActiveBg: '#B8860B',
  chipActiveText: '#ffffff',
  chipText: '#374151',
  iconBg: '#E0F2FE',
  promoBg: '#fffbeb',
  promoBorder: '#fde68a',
  promoText: '#b45309',
  promoTitle: '#92400e',
  walletCardBg: F.bg,
  walletCardText: '#ffffff',
  blockedBg: '#fef2f2',
  blockedBorder: '#fecaca',
  statusDot: '#9ca3af',
};

const darkColors: ThemeColors = {
  bg: '#0A0E17',
  cardBg: '#131B2E',
  headerBg: '#131B2E',
  text: '#F8FAFC',
  subtext: '#94A3B8',
  border: '#1E293B',
  inputBg: '#1C263B',
  inputBorder: '#1E293B',
  primary: F.blue,
  primaryLight: F.highlight,
  primaryDark: '#1D4ED8',
  accent: F.gold,
  success: '#22c55e',
  warning: '#f59e0b',
  error: '#ef4444',
  shadow: '#000',
  shadowOpacity: 0.3,
  tabBarBg: '#1a1a1a',
  tabBarBorder: '#2a2a2a',
  chipBg: '#222222',
  chipActiveBg: '#B8860B',
  chipActiveText: '#ffffff',
  chipText: '#d1d5db',
  iconBg: '#1e293b',
  promoBg: '#1c1c1c',
  promoBorder: '#3a3a1a',
  promoText: '#fbbf24',
  promoTitle: '#fcd34d',
  walletCardBg: F.bg,
  walletCardText: '#f5f5f5',
  blockedBg: '#2a1515',
  blockedBorder: '#3a2020',
  statusDot: '#4b5563',
};

interface ThemeContextType {
  mode: ThemeMode;
  colors: ThemeColors;
  toggle: () => void;
  /** Liquid Glass visual mode */
  glassMode: boolean;
  setGlassMode: (on: boolean) => void;
  toggleGlass: () => void;
}

const ThemeContext = createContext<ThemeContextType>({
  mode: 'light',
  colors: lightColors,
  toggle: () => {},
  glassMode: false,
  setGlassMode: () => {},
  toggleGlass: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>('light');
  const [glassMode, setGlassModeState] = useState(false);

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem('fanek-theme'),
      AsyncStorage.getItem('fanek-glass-mode'),
    ])
      .then(([savedTheme, savedGlass]) => {
        if (savedTheme === 'light' || savedTheme === 'dark') setMode(savedTheme);
        if (savedGlass === '1') setGlassModeState(true);
      })
      .catch(() => {});
  }, []);

  const toggle = useCallback(() => {
    hapticSelection();
    setMode((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      AsyncStorage.setItem('fanek-theme', next).catch(() => {});
      return next;
    });
  }, []);

  const setGlassMode = useCallback((on: boolean) => {
    setGlassModeState(on);
    AsyncStorage.setItem('fanek-glass-mode', on ? '1' : '0').catch(() => {});
  }, []);

  const toggleGlass = useCallback(() => {
    hapticSelection();
    setGlassModeState((prev) => {
      const next = !prev;
      AsyncStorage.setItem('fanek-glass-mode', next ? '1' : '0').catch(() => {});
      return next;
    });
  }, []);

  const colors = mode === 'light' ? lightColors : darkColors;

  return (
    <ThemeContext.Provider
      value={{ mode, colors, toggle, glassMode, setGlassMode, toggleGlass }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
