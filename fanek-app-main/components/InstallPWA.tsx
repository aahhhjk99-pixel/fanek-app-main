import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Download, X } from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppButton } from '@/components/AppButton';
import { useTheme } from '@/lib/theme-context';
import { Radius, Space, Typography } from '@/lib/design-system';

const DISMISS_KEY = 'fanek.pwa_install_dismissed';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

/**
 * لافتة تثبيت PWA على الويب (Chrome/Edge/Android).
 * على iOS تظهر تعليمات "إضافة إلى الشاشة الرئيسية".
 */
export function InstallPWA() {
  const { colors } = useTheme();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

    let mounted = true;
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      // iOS Safari
      (window.navigator as any).standalone === true;

    if (isStandalone) return;

    AsyncStorage.getItem(DISMISS_KEY)
      .then((v) => {
        if (!mounted || v === '1') return;

        const ua = window.navigator.userAgent || '';
        const isIOS = /iPad|iPhone|iPod/.test(ua);
        if (isIOS) {
          setIosHint(true);
          setVisible(true);
          return;
        }

        const onPrompt = (event: Event) => {
          event.preventDefault();
          setDeferred(event as BeforeInstallPromptEvent);
          setVisible(true);
        };
        window.addEventListener('beforeinstallprompt', onPrompt);
        // cleanup stored on window for unmount
        (window as any).__fanekPwaPromptHandler = onPrompt;
      })
      .catch(() => {});

    return () => {
      mounted = false;
      const handler = (window as any).__fanekPwaPromptHandler;
      if (handler) window.removeEventListener('beforeinstallprompt', handler);
    };
  }, []);

  const dismiss = async () => {
    setVisible(false);
    setDeferred(null);
    await AsyncStorage.setItem(DISMISS_KEY, '1').catch(() => {});
  };

  const install = async () => {
    if (!deferred) return;
    try {
      await deferred.prompt();
      await deferred.userChoice;
    } catch {
      // ignore
    } finally {
      setDeferred(null);
      setVisible(false);
    }
  };

  if (!visible) return null;

  return (
    <View
      style={[styles.wrap, { backgroundColor: colors.cardBg, borderColor: colors.border }]}
      accessibilityRole="summary"
    >
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, { color: colors.text }]}>ثبّت تطبيق فنيك</Text>
        <Text style={[styles.desc, { color: colors.subtext }]}>
          {iosHint
            ? 'على Safari: اضغط مشاركة ثم «إضافة إلى الشاشة الرئيسية».'
            : 'ثبّته على جهازك للوصول السريع والعمل بشكل أفضل.'}
        </Text>
      </View>
      {!iosHint && deferred ? (
        <AppButton variant="primary" onPress={install} style={styles.installBtn} size="sm">
          <Download color="#fff" size={16} />
          <Text style={styles.installText}>تثبيت</Text>
        </AppButton>
      ) : null}
      <AppButton onPress={dismiss} accessibilityLabel="إغلاق" style={styles.closeBtn}>
        <X color={colors.subtext} size={18} />
      </AppButton>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: Space.md,
    right: Space.md,
    bottom: Space.xl,
    zIndex: 50,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  title: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.size.md,
    textAlign: 'right',
  },
  desc: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.size.sm,
    textAlign: 'right',
    marginTop: 2,
    lineHeight: 20,
  },
  installBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  installText: {
    color: '#fff',
    fontFamily: Typography.fontFamily.bold,
    fontSize: 13,
    marginRight: 4,
  },
  closeBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
