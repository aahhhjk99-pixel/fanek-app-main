import { supabase } from '@/lib/supabase';
import { COMMISSION_RATE, PROMO_CUSTOMER_DISCOUNT, WARRANTY_DAYS } from '@/lib/constants';

export type AppSettings = {
  commission_rate: number;
  visit_fee: number;
  promo_customer_discount: number;
  warranty_days: number;
  min_technician_balance: number;
  held_balance_percent: number;
};

let cache: AppSettings | null = null;
let cacheAt = 0;
const TTL_MS = 60_000;

const defaults: AppSettings = {
  commission_rate: COMMISSION_RATE,
  visit_fee: 15,
  promo_customer_discount: PROMO_CUSTOMER_DISCOUNT,
  warranty_days: WARRANTY_DAYS,
  min_technician_balance: 20,
  held_balance_percent: 10,
};

/** قراءة إعدادات التطبيق من app_settings مع كاش قصير */
export async function getAppSettings(): Promise<AppSettings> {
  if (cache && Date.now() - cacheAt < TTL_MS) return cache;
  try {
    const { data, error } = await supabase.from('app_settings').select('key, value');
    if (error || !data?.length) {
      cache = defaults;
      cacheAt = Date.now();
      return defaults;
    }
    const map: Record<string, string> = {};
    data.forEach((row: any) => {
      map[row.key] = String(row.value);
    });
    const num = (k: string, fb: number) => {
      const v = parseFloat(map[k] ?? '');
      return Number.isFinite(v) ? v : fb;
    };
    cache = {
      commission_rate: num('commission_rate', defaults.commission_rate),
      visit_fee: num('visit_fee', defaults.visit_fee),
      promo_customer_discount: num('promo_customer_discount', defaults.promo_customer_discount),
      warranty_days: num('warranty_days', defaults.warranty_days),
      min_technician_balance: num('min_technician_balance', defaults.min_technician_balance),
      held_balance_percent: num('held_balance_percent', defaults.held_balance_percent),
    };
    cacheAt = Date.now();
    return cache;
  } catch {
    return defaults;
  }
}

export function clearSettingsCache() {
  cache = null;
  cacheAt = 0;
}
