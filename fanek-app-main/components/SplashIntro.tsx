import { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import { F } from '@/lib/fanek-theme';
import { BRAND_NAME, BRAND_LOGO } from '@/lib/constants';

export default function SplashIntro({ onDone }: { onDone?: () => void }) {
  const opacity = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(0.86)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.spring(scale, { toValue: 1, friction: 7, useNativeDriver: true }),
      Animated.delay(900),
      Animated.timing(opacity, { toValue: 0, duration: 350, useNativeDriver: true }),
    ]).start(() => onDone?.());
  }, [onDone, opacity, scale]);

  return (
    <Animated.View style={[styles.root, { opacity }]} pointerEvents="auto">
      <Animated.View style={{ alignItems: 'center', transform: [{ scale }] }}>
        <View style={styles.logoRing}>
          <Image source={require('../assets/images/icon.png')} style={styles.logo} resizeMode="contain" />
        </View>
        <Text style={styles.brand}>{BRAND_NAME} {BRAND_LOGO}</Text>
        <Text style={styles.tagline}>فنيون محترفون، يصلون لباب بيتك</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 99, backgroundColor: F.bg, alignItems: 'center', justifyContent: 'center' },
  logoRing: { width: 128, height: 128, borderRadius: 64, borderWidth: 2, borderColor: F.gold, backgroundColor: F.surface, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 92, height: 92 },
  brand: { marginTop: 22, color: F.text, fontFamily: 'Cairo-Bold', fontSize: 30 },
  tagline: { marginTop: 6, color: F.gold, fontFamily: 'Cairo-Medium', fontSize: 14 },
});
