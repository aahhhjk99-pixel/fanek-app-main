import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Respect system "Reduce Motion" / prefers-reduced-motion.
 */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => {
        if (mounted) setReduce(!!v);
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      (v: boolean) => setReduce(!!v)
    );

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        const apply = () => setReduce(!!mq.matches);
        apply();
        mq.addEventListener?.('change', apply);
        return () => {
          mounted = false;
          mq.removeEventListener?.('change', apply);
          // @ts-expect-error RN subscription shape
          sub?.remove?.();
        };
      } catch {
        // ignore
      }
    }

    return () => {
      mounted = false;
      // @ts-expect-error RN subscription shape
      sub?.remove?.();
    };
  }, []);

  return reduce;
}
