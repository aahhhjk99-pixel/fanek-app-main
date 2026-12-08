import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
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
 * شريط سفلي عائم عادي: يختفي عند النزول ويظهر عند الصعود.
 */
export function FanekTabBar({ state, descriptors, navigation }: Props) {
  const { colors } = useTheme();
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

  return (
    <Animated.View
      pointerEvents={hidden ? 'none' : 'auto'}
      style={[
        styles.float,
        {
          bottom: Math.max(insets.bottom, 12),
          backgroundColor: 'transparent',
          transform: [{ translateY: translate }],
        },
      ]}
    >
      <View
        style={[
          styles.bar,
          {
            backgroundColor: colors.tabBarBg,
            borderColor: colors.border,
          },
        ]}
      >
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
    left: 0,
    right: 0,
    borderRadius: 0,
    paddingTop: 6,
    paddingBottom: 0,
  },
  bar: {
    height: 68,
    borderRadius: 22,
    borderWidth: 0,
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
