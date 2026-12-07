import AsyncStorage from '@react-native-async-storage/async-storage';

type CacheEntry<T> = {
  data: T;
  savedAt: number;
  ttlMs: number;
};

const memory = new Map<string, CacheEntry<unknown>>();

const PREFIX = 'fanek-cache:';

export const CacheTTL = {
  /** Services list — relatively stable */
  services: 10 * 60 * 1000,
  /** Public technician directory */
  technicians: 5 * 60 * 1000,
  /** Active offers */
  offers: 3 * 60 * 1000,
  /** Generic short */
  short: 60 * 1000,
} as const;

/**
 * In-memory + AsyncStorage cache with TTL.
 * Do NOT use for live order status or auth tokens.
 */
export async function cacheGet<T>(key: string): Promise<T | null> {
  const full = PREFIX + key;
  const mem = memory.get(full) as CacheEntry<T> | undefined;
  if (mem && Date.now() - mem.savedAt < mem.ttlMs) {
    return mem.data;
  }
  try {
    const raw = await AsyncStorage.getItem(full);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (Date.now() - parsed.savedAt >= parsed.ttlMs) {
      AsyncStorage.removeItem(full).catch(() => {});
      memory.delete(full);
      return null;
    }
    memory.set(full, parsed);
    return parsed.data;
  } catch {
    return null;
  }
}

export async function cacheSet<T>(key: string, data: T, ttlMs: number): Promise<void> {
  const full = PREFIX + key;
  const entry: CacheEntry<T> = { data, savedAt: Date.now(), ttlMs };
  memory.set(full, entry);
  try {
    await AsyncStorage.setItem(full, JSON.stringify(entry));
  } catch {
    // storage full / private mode — memory still works for session
  }
}

export async function cacheInvalidate(key: string): Promise<void> {
  const full = PREFIX + key;
  memory.delete(full);
  try {
    await AsyncStorage.removeItem(full);
  } catch {
    // ignore
  }
}

export async function cacheInvalidatePrefix(prefix: string): Promise<void> {
  const fullPrefix = PREFIX + prefix;
  for (const k of memory.keys()) {
    if (k.startsWith(fullPrefix)) memory.delete(k);
  }
  try {
    const keys = await AsyncStorage.getAllKeys();
    const toRemove = keys.filter((k) => k.startsWith(fullPrefix));
    if (toRemove.length) await AsyncStorage.multiRemove(toRemove);
  } catch {
    // ignore
  }
}

/**
 * Read cache first, then fetch. Updates cache on success.
 * `staleWhileRevalidate`: return stale data immediately and refresh in background.
 */
export async function cacheFetch<T>(options: {
  key: string;
  ttlMs: number;
  fetcher: () => Promise<T>;
  staleWhileRevalidate?: boolean;
}): Promise<{ data: T; fromCache: boolean; savedAt?: number }> {
  const cached = await cacheGet<T>(options.key);
  const mem = memory.get(PREFIX + options.key) as CacheEntry<T> | undefined;

  if (cached != null && options.staleWhileRevalidate) {
    options
      .fetcher()
      .then((fresh) => cacheSet(options.key, fresh, options.ttlMs))
      .catch(() => {});
    return { data: cached, fromCache: true, savedAt: mem?.savedAt };
  }

  if (cached != null) {
    return { data: cached, fromCache: true, savedAt: mem?.savedAt };
  }

  const data = await options.fetcher();
  await cacheSet(options.key, data, options.ttlMs);
  return { data, fromCache: false, savedAt: Date.now() };
}
