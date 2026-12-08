import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useTheme } from '@/lib/theme-context';
import { installWebScrollSpy } from '@/lib/tab-bar-scroll';

const GLASS_CSS = `
html.fanek-glass, html.fanek-glass body {
  background:
    radial-gradient(circle at 12% 16%, rgba(37,99,235,0.55), transparent 42%),
    radial-gradient(circle at 88% 10%, rgba(229,184,75,0.42), transparent 34%),
    radial-gradient(circle at 78% 78%, rgba(56,189,248,0.32), transparent 40%),
    radial-gradient(circle at 18% 86%, rgba(168,85,247,0.30), transparent 38%),
    #070b16 !important;
}
html.fanek-glass[data-mode="light"], html.fanek-glass[data-mode="light"] body {
  background:
    radial-gradient(circle at 10% 14%, rgba(59,130,246,0.38), transparent 40%),
    radial-gradient(circle at 90% 8%, rgba(229,184,75,0.46), transparent 34%),
    radial-gradient(circle at 72% 82%, rgba(125,211,252,0.55), transparent 42%),
    radial-gradient(circle at 18% 88%, rgba(196,181,253,0.45), transparent 36%),
    #e7eef8 !important;
}
html.fanek-glass div[style*="border-radius"] {
  -webkit-backdrop-filter: blur(26px) saturate(1.85) !important;
  backdrop-filter: blur(26px) saturate(1.85) !important;
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.42), 0 10px 28px rgba(0,0,0,0.12) !important;
}
html.fanek-glass[data-mode="dark"] div[style*="border-radius"] {
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.28), 0 12px 32px rgba(0,0,0,0.28) !important;
}
`;

/**
 * خلفية ملوّنة ضبابية + تفعيل زجاج الويب على كل الأسطح المستديرة.
 * الشريط السفلي يسمع التمرير من هنا على الويب.
 */
export function GlassRuntime() {
  const { liquidGlass, mode } = useTheme();

  useEffect(() => installWebScrollSpy(), []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.toggle('fanek-glass', liquidGlass);
    root.dataset.mode = mode;
    if (!document.getElementById('fanek-glass-css')) {
      const style = document.createElement('style');
      style.id = 'fanek-glass-css';
      style.textContent = GLASS_CSS;
      document.head.appendChild(style);
    }
  }, [liquidGlass, mode]);

  if (!liquidGlass) return null;

  const dark = mode === 'dark';

  return (
    <View pointerEvents="none" style={styles.layer}>
      <View style={[styles.blob, styles.a, { backgroundColor: dark ? 'rgba(37,99,235,0.55)' : 'rgba(59,130,246,0.35)' }]} />
      <View style={[styles.blob, styles.b, { backgroundColor: dark ? 'rgba(229,184,75,0.38)' : 'rgba(229,184,75,0.42)' }]} />
      <View style={[styles.blob, styles.c, { backgroundColor: dark ? 'rgba(56,189,248,0.28)' : 'rgba(125,211,252,0.5)' }]} />
      <View style={[styles.blob, styles.d, { backgroundColor: dark ? 'rgba(168,85,247,0.28)' : 'rgba(196,181,253,0.45)' }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 0,
  },
  blob: {
    position: 'absolute',
    borderRadius: 999,
  },
  a: { width: 280, height: 280, top: -40, left: -60 },
  b: { width: 220, height: 220, top: 40, right: -50 },
  c: { width: 260, height: 260, bottom: 80, right: -30 },
  d: { width: 240, height: 240, bottom: -20, left: -40 },
});
