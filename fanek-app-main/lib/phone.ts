export function normalizeLibyaPhone(value: string): string {
  const digits = value.replace(/[^0-9]/g, '');

  if (digits.startsWith('00218')) {
    return `+${digits.slice(2)}`;
  }
  if (digits.startsWith('218')) {
    return `+${digits}`;
  }
  if (digits.startsWith('0')) {
    return `+218${digits.slice(1)}`;
  }
  return `+218${digits}`;
}

/** البريد الأساسي للمصادقة (الصيغة الحالية) */
export function getAuthEmailForPhone(value: string): string {
  return `${normalizeLibyaPhone(value)}@services.ly`;
}

/**
 * كل الصيغ المحتملة التي قد يكون الحساب أُنشئ بها سابقاً.
 * يُستخدم عند تسجيل الدخول لتجنب فشل "Invalid login credentials" بسبب اختلاف الصيغة.
 */
export function getAuthEmailCandidatesForPhone(value: string): string[] {
  const digits = value.replace(/[^0-9]/g, '');
  let national = digits;
  if (national.startsWith('00218')) national = national.slice(5);
  else if (national.startsWith('218')) national = national.slice(3);
  else if (national.startsWith('0')) national = national.slice(1);

  // 9xxxxxxxx (بدون صفر)
  if (national.length === 10 && national.startsWith('0')) {
    national = national.slice(1);
  }

  const local = national.startsWith('9') ? national : `9${national}`;
  const withZero = local.startsWith('0') ? local : `0${local}`;
  const e164 = `+218${local.replace(/^0/, '')}`;
  const e164NoPlus = `218${local.replace(/^0/, '')}`;

  const domains = ['services.ly', 'fanek.ly', 'fanek.app'];
  const locals = [e164, e164NoPlus, withZero, local];

  const out: string[] = [];
  for (const d of domains) {
    for (const l of locals) {
      out.push(`${l}@${d}`);
    }
  }
  // إزالة التكرار مع الإبقاء على الترتيب
  return [...new Set(out)];
}

export function isValidLibyaPhone(value: string): boolean {
  const n = normalizeLibyaPhone(value);
  // +218 9X XXXXXXX — شبكة ليبيا للموبايل
  return /^\+2189[1-5]\d{7}$/.test(n);
}
