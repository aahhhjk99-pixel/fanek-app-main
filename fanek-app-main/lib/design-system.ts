/**
 * FANEK Design System — توكنات مركزية
 * يجب استخدام هذه القيم في كل الشاشات والمكونات بدلاً من القيم المباشرة.
 */
import { F } from '@/lib/fanek-theme';

/** نصف القطر */
export const Radius = {
  xs: 8,
  sm: 12,
  md: 14,
  lg: 16,
  xl: 20,
  xxl: 28,
  full: 999,
} as const;

/** المسافات */
export const Space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

/** الحركة */
export const Motion = {
  fast: 150,
  normal: 280,
  slow: 420,
  springFriction: 9,
  springTension: 55,
} as const;

/** الحد الأدنى لحجم اللمس (Accessibility) */
export const Touch = {
  minSize: 44,
} as const;

/** الطباعة */
export const Typography = {
  fontFamily: {
    regular: 'Cairo-Regular',
    medium: 'Cairo-Medium',
    semiBold: 'Cairo-SemiBold',
    bold: 'Cairo-Bold',
  },
  size: {
    xs: 11,
    sm: 13,
    md: 15,
    lg: 17,
    xl: 20,
    xxl: 24,
    display: 28,
  },
  lineHeight: {
    tight: 1.25,
    normal: 1.5,
    relaxed: 1.75,
  },
} as const;

/** الظلال */
export const Shadow = {
  sm: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 3,
    elevation: 2,
  },
  md: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 4,
  },
  lg: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 8,
  },
} as const;

/** ألوان ثابتة من هوية FANEK (للاستخدام خارج الثيم) */
export const Brand = {
  ...F,
  success: '#22c55e',
  warning: '#f59e0b',
  error: '#ef4444',
  white: '#FFFFFF',
  black: '#000000',
} as const;

/** حالات الأزرار والحقول */
export const ComponentTokens = {
  button: {
    height: 52,
    heightSm: 44,
    heightIcon: 48,
    borderRadius: Radius.md,
    fontSize: Typography.size.md,
    iconSize: 26,
    iconSizeSm: 22,
  },
  input: {
    height: 52,
    borderRadius: Radius.md,
    fontSize: Typography.size.md,
  },
  card: {
    borderRadius: Radius.lg,
    padding: Space.lg,
  },
  modal: {
    borderRadius: Radius.xl,
  },
  tabBar: {
    height: 64,
  },
} as const;

/** حالات فارغة / تحميل / خطأ — نصوص افتراضية */
export const States = {
  empty: {
    title: 'لا توجد بيانات',
    description: 'لم يتم العثور على عناصر لعرضها حالياً.',
  },
  error: {
    title: 'حدث خطأ',
    description: 'تعذر تحميل البيانات. يرجى المحاولة مرة أخرى.',
  },
  loading: {
    title: 'جاري التحميل...',
  },
  offline: {
    title: 'أنت غير متصل',
    description: 'تحقق من اتصال الإنترنت وحاول مجدداً.',
  },
} as const;
