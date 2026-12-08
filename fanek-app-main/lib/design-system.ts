/** Design tokens موحّدة — نصف القطر، الحركة، المسافات */
export const Radius = {
  xs: 8,
  sm: 12,
  md: 14,
  lg: 16,
  xl: 20,
  xxl: 28,
  full: 999,
} as const;

export const Space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const Motion = {
  fast: 150,
  normal: 280,
  slow: 420,
  springFriction: 9,
  springTension: 55,
} as const;

export const Touch = {
  minSize: 44,
} as const;
