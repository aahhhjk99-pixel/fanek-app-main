import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { F } from '@/lib/fanek-theme';
import { loadHapticsPref } from '@/lib/haptics';

export type ThemeMode = 'light' | 'dark';

export interface ThemeColors {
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
  chipActiveBg: F.blue,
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
  tabBarBg: '#0A0E17',
  tabBarBorder: '#1E293B',
  chipBg: '#1C263B',
  chipActiveBg: F.blue,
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

function applyGlass(base: ThemeColors, mode: ThemeMode): ThemeColors {
  if (mode === 'light') {
    return {
      ...base,
      bg: 'rgba(232, 240, 252, 0.28)',
      cardBg: 'rgba(255,255,255,0.42)',
      headerBg: 'rgba(255,255,255,0.34)',
      inputBg: 'rgba(255,255,255,0.40)',
      inputBorder: 'rgba(255,255,255,0.7)',
      border: 'rgba(255,255,255,0.62)',
      chipBg: 'rgba(255,255,255,0.38)',
      tabBarBg: 'rgba(255,255,255,0.36)',
      iconBg: 'rgba(255,255,255,0.45)',
      promoBg: 'rgba(255,251,235,0.42)',
      promoBorder: 'rgba(229,184,75,0.45)',
    };
  }
  return {
    ...base,
    bg: 'rgba(8, 12, 24, 0.22)',
    cardBg: 'rgba(255,255,255,0.12)',
    headerBg: 'rgba(18, 22, 38, 0.28)',
    inputBg: 'rgba(255,255,255,0.10)',
    inputBorder: 'rgba(255,255,255,0.22)',
    border: 'rgba(255,255,255,0.20)',
    chipBg: 'rgba(255,255,255,0.10)',
    tabBarBg: 'rgba(255,255,255,0.12)',
    iconBg: 'rgba(255,255,255,0.12)',
    promoBg: 'rgba(255,255,255,0.08)',
    promoBorder: 'rgba(229,184,75,0.35)',
    walletCardBg: 'rgba(10,14,23,0.35)',
  };
}

interface ThemeContextType {
  mode: ThemeMode;
  colors: ThemeColors;
  toggle: () => void;
  liquidGlass: boolean;
  setLiquidGlass: (v: boolean) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  mode: 'dark',
  colors: darkColors,
  toggle: () => {},
  liquidGlass: false,
  setLiquidGlass: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>('dark');
  const [liquidGlass, setLiquidGlassState] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem('fanek-theme')
      .then((saved) => {
        if (saved === 'light' || saved === 'dark') setMode(saved);
      })
      .catch(() => {});
    AsyncStorage.getItem('fanek.liquid_glass')
      .then((v) => {
        if (v === '1') setLiquidGlassState(true);
      })
      .catch(() => {});
    loadHapticsPref().catch(() => {});
  }, []);

  const toggle = useCallback(() => {
    setMode((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      AsyncStorage.setItem('fanek-theme', next).catch(() => {});
      return next;
    });
  }, []);

  const setLiquidGlass = useCallback((v: boolean) => {
    setLiquidGlassState(v);
    AsyncStorage.setItem('fanek.liquid_glass', v ? '1' : '0').catch(() => {});
  }, []);

  const base = mode === 'light' ? lightColors : darkColors;
  const colors = liquidGlass ? applyGlass(base, mode) : base;

  return (
    <ThemeContext.Provider value={{ mode, colors, toggle, liquidGlass, setLiquidGlass }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
