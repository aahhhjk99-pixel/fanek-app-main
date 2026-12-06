// هوية FANEK البصرية المشتركة بين Auth وبقية التطبيق.
export const F = {
  bg: '#0A0E17',
  surface: '#131B2E',
  highlight: '#1C263B',
  border: '#1E293B',
  blue: '#2563EB',
  lightBlue: '#38BDF8',
  gold: '#E5B84B',
  goldTint: 'rgba(229, 184, 75, 0.15)',
  text: '#F8FAFC',
  textSecondary: '#94A3B8',
  cta: ['#2563EB', '#1D4ED8'] as [string, string],
  goldGradient: ['#D4AF37', '#F3D06B'] as [string, string],
} as const;
