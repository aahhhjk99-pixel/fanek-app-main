import AsyncStorage from '@react-native-async-storage/async-storage';

type Entry<T> = { at: number; data: T };

export async function cacheGet<T>(key: string, ttlMs: number): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(`fanek.cache.${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Entry<T>;
    if (!parsed?.at || Date.now() - parsed.at > ttlMs) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export async function cacheSet<T>(key: string, data: T): Promise<void> {
  try {
    const entry: Entry<T> = { at: Date.now(), data };
    await AsyncStorage.setItem(`fanek.cache.${key}`, JSON.stringify(entry));
  } catch {}
}

export async function cacheClear(prefix = 'fanek.cache.'): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const mine = keys.filter((k) => k.startsWith(prefix));
    if (mine.length) await AsyncStorage.multiRemove(mine);
  } catch {}
}

/** TTL مقترح: خدمات 10 دقائق — طلبات حية لا تُخزَّن */
export const CacheTTL = {
  services: 10 * 60 * 1000,
  offers: 5 * 60 * 1000,
  settings: 60 * 1000,
} as const;
