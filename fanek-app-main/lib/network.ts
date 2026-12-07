import { useEffect, useState, useCallback } from 'react';
import { AppState, Platform } from 'react-native';

export type NetworkStatus = {
  isOnline: boolean;
  /** true while first check is running */
  checking: boolean;
  lastCheckedAt: number | null;
  refresh: () => Promise<void>;
};

let listeners: Array<(online: boolean) => void> = [];
let currentOnline = true;
let initialized = false;

function notify(online: boolean) {
  currentOnline = online;
  listeners.forEach((l) => l(online));
}

async function probeOnline(): Promise<boolean> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
    return navigator.onLine !== false;
  }
  try {
    // Lightweight HEAD to a public endpoint; short timeout
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 4000);
    const res = await fetch('https://clients3.google.com/generate_204', {
      method: 'HEAD',
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(t);
    return res.ok || res.status === 204 || res.status === 0;
  } catch {
    // Fallback: try supabase domain is not reliable offline; treat as offline
    return false;
  }
}

async function initNetworkMonitor() {
  if (initialized) return;
  initialized = true;

  // Prefer NetInfo when installed (optional peer)
  try {
    // Dynamic require so app runs without the package
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const NetInfo = require('@react-native-community/netinfo');
    if (NetInfo?.addEventListener) {
      NetInfo.addEventListener((state: { isConnected?: boolean | null; isInternetReachable?: boolean | null }) => {
        const online =
          state.isConnected !== false && state.isInternetReachable !== false;
        notify(!!online);
      });
      const state = await NetInfo.fetch();
      notify(state.isConnected !== false && state.isInternetReachable !== false);
      return;
    }
  } catch {
    // package not installed — use probe + AppState
  }

  const run = async () => {
    const online = await probeOnline();
    notify(online);
  };
  await run();

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.addEventListener('online', () => notify(true));
    window.addEventListener('offline', () => notify(false));
  }

  AppState.addEventListener('change', (s) => {
    if (s === 'active') run();
  });
}

/**
 * Hook: network online/offline status with optional NetInfo.
 * Works without @react-native-community/netinfo (probe fallback).
 */
export function useNetworkStatus(): NetworkStatus {
  const [isOnline, setIsOnline] = useState(currentOnline);
  const [checking, setChecking] = useState(!initialized);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);

  useEffect(() => {
    let mounted = true;
    const onChange = (online: boolean) => {
      if (!mounted) return;
      setIsOnline(online);
      setLastCheckedAt(Date.now());
      setChecking(false);
    };
    listeners.push(onChange);

    initNetworkMonitor().then(() => {
      if (mounted) {
        setIsOnline(currentOnline);
        setChecking(false);
        setLastCheckedAt(Date.now());
      }
    });

    return () => {
      mounted = false;
      listeners = listeners.filter((l) => l !== onChange);
    };
  }, []);

  const refresh = useCallback(async () => {
    setChecking(true);
    const online = await probeOnline();
    notify(online);
    setIsOnline(online);
    setLastCheckedAt(Date.now());
    setChecking(false);
  }, []);

  return { isOnline, checking, lastCheckedAt, refresh };
}
