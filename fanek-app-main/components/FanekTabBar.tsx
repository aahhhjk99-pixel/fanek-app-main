import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme-context';
import { useAuth } from '@/lib/auth';
import { subscribeTabBar } from '@/lib/tab-bar-scroll';

type Props = {
  state: { index: number; routes: { key: string; name: string }[] };
  descriptors: Record<string, { options: Record<string, any> }>;
  navigation: { emit: (e: any) => any; navigate: (name: string) => void };
};

/**
 * شريط سفلي عائم: يختفي عند النزول ويظهر عند الصعود.
 * في وضع الزجاج يأخذ ضبابية حقيقية تتبدل مع الداكن/الساطع.
 */
export function FanekTabBar({ state, descriptors, navigation }: Props) {
  const { colors, mode, liquidGlass } = useTheme();
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  const translate = useRef(new Animated.Value(0)).current;
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    return subscribeTabBar((visible) => {
      setHidden(!visible);
      Animated.spring(translate, {
        toValue: visible ? 0 : 140,
        useNativeDriver: true,
        speed: 20,
        bounciness: 4,
      }).start();
    });
  }, [translate]);

  const role = (profile?.role || 'customer').toLowerCase();
  const canSeeWallet = role === 'customer' || role === 'technician';
  const routes = state.routes.filter((route) => {
    if (route.name === 'wallet-tab' && !canSeeWallet) return false;
    return descriptors[route.key]?.options?.href !== null;
  });

  const glassWeb =
    Platform.OS === 'web'
      ? ({
          backdropFilter: 'blur(28px) saturate(1.9)',
          WebkitBackdropFilter: 'blur(28px) saturate(1.9)',
        } as object)
      : null;

  const barBg = liquidGlass
    ? mode === 'dark'
      ? 'rgba(10,14,23,0.92)'
      : 'rgba(255,255,255,0.92)'
    : colors.tabBarBg;

  const border = liquidGlass
    ? mode === 'dark'
      ? 'rgba(148,163,184,0.28)'
      : 'rgba(148,163,184,0.34)'
    : colors.border;

  return (
    <Animated.View
      pointerEvents={hidden ? 'none' : 'auto'}
      style={[
        styles.float,
        {
          bottom: Math.max(insets.bottom, 12),
          transform: [{ translateY: translate }],
        },
      ]}
    >
      <View
        style={[
          styles.bar,
          glassWeb,
          {
            backgroundColor: barBg,
            borderColor: border,
          },
        ]}
      >
        <View
          pointerEvents="none"
          style={[
            styles.sheen,
            { backgroundColor: mode === 'dark' ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.65)' },
          ]}
        />
        {routes.map((route) => {
          const { options } = descriptors[route.key];
          const focused = state.routes[state.index]?.key === route.key;
          const color = focused ? colors.primary : colors.subtext;
          const label = options.title ?? route.name;
          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
          };
          return (
            <Pressable key={route.key} onPress={onPress} style={styles.item} accessibilityRole="button">
              {options.tabBarIcon?.({ color, size: 22, focused })}
              <Text style={[styles.label, { color }]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  float: {
    position: 'absolute',
    left: 16,
    right: 16,
    backgroundColor: 'transparent',
  },
  bar: {
    height: 68,
    borderRadius: 28,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    overflow: 'hidden',
    paddingHorizontal: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 8,
  },
  sheen: {
    position: 'absolute',
    top: 0,
    left: 16,
    right: 16,
    height: 1,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 52,
    paddingVertical: 5,
  },
  label: {
    fontFamily: 'Cairo-Medium',
    fontSize: 11,
  },
});
