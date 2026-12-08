import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import {
  View,
  Text,
  StyleSheet,
  StatusBar,
  Image,
  Animated,
  Easing,
  Dimensions,
} from 'react-native';
import { AppButton } from '@/components/AppButton';
import { LinearGradient } from 'expo-linear-gradient';
import { BRAND_NAME, BRAND_LOGO } from '@/lib/constants';
import { useTheme } from '@/lib/theme-context';
import { useAuth } from '@/lib/auth';

const { width: W } = Dimensions.get('window');

/**
 * شاشة ما قبل الدخول:
 * دراجة فنّيك تتحرك → يظهر الاسم والشعار → أزرار (تسجيل الدخول فقط كمسار رئيسي)
 */
export default function WelcomeScreen() {
  const { colors, mode } = useTheme();
  const auth = useAuth();
  const session = auth?.session;
  const loading = auth?.loading;

  const [phase, setPhase] = useState<'ride' | 'brand' | 'actions'>('ride');

  const bikeX = useRef(new Animated.Value(-80)).current;
  const bikeBounce = useRef(new Animated.Value(0)).current;
  const brandOpacity = useRef(new Animated.Value(0)).current;
  const brandScale = useRef(new Animated.Value(0.85)).current;
  const actionsOpacity = useRef(new Animated.Value(0)).current;
  const actionsY = useRef(new Animated.Value(24)).current;

  useEffect(() => {
    if (!loading && session) {
      router.replace('/(tabs)');
    }
  }, [session, loading]);

  useEffect(() => {
    const bounce = Animated.loop(
      Animated.sequence([
        Animated.timing(bikeBounce, {
          toValue: 1,
          duration: 280,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(bikeBounce, {
          toValue: 0,
          duration: 280,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    bounce.start();

    Animated.timing(bikeX, {
      toValue: W * 0.5 - 40,
      duration: 1600,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      bounce.stop();
      setPhase('brand');
      Animated.parallel([
        Animated.timing(brandOpacity, { toValue: 1, duration: 450, useNativeDriver: true }),
        Animated.spring(brandScale, { toValue: 1, friction: 7, tension: 50, useNativeDriver: true }),
      ]).start(() => {
        setTimeout(() => {
          setPhase('actions');
          Animated.parallel([
            Animated.timing(actionsOpacity, { toValue: 1, duration: 380, useNativeDriver: true }),
            Animated.spring(actionsY, { toValue: 0, friction: 9, tension: 55, useNativeDriver: true }),
          ]).start();
        }, 350);
      });
    });

    return () => bounce.stop();
  }, []);

  const bounceY = bikeBounce.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <LinearGradient colors={['#0A0E17', '#131B2E', '#1E3A8A']} style={StyleSheet.absoluteFill} />

      {/* مسار الطريق */}
      <View style={styles.road} />

      {/* دراجة متحركة */}
      <Animated.View
        style={[
          styles.bikeWrap,
          { transform: [{ translateX: bikeX }, { translateY: bounceY }] },
        ]}
      >
        <Text style={styles.bikeEmoji} accessibilityLabel="دراجة فنّيك">
          🏍️
        </Text>
        <View style={styles.bikeBadge}>
          <Image source={require('../../assets/images/icon.png')} style={styles.bikeIcon} />
        </View>
      </Animated.View>

      {/* العلامة */}
      <Animated.View
        style={[
          styles.brandBlock,
          { opacity: brandOpacity, transform: [{ scale: brandScale }] },
        ]}
      >
        <View style={styles.logoRing}>
          <Image source={require('../../assets/images/icon.png')} style={styles.logo} />
        </View>
        <Text style={styles.brandName}>
          {BRAND_NAME} {BRAND_LOGO}
        </Text>
        <Text style={styles.slogan}>فنيون محترفون يصلون لباب بيتك</Text>
      </Animated.View>

      {/* أزرار — تسجيل الدخول الجديد فقط كمسار رئيسي */}
      <Animated.View
        style={[
          styles.actions,
          {
            opacity: actionsOpacity,
            transform: [{ translateY: actionsY }],
          },
        ]}
        pointerEvents={phase === 'actions' ? 'auto' : 'none'}
      >
        <AppButton
          variant="primary"
          style={styles.primaryBtn}
          onPress={() => router.push('/(auth)/login')}
          accessibilityLabel="تسجيل الدخول"
        >
          <Text style={styles.primaryBtnText}>تسجيل الدخول</Text>
        </AppButton>

        <AppButton
          variant="outline"
          style={styles.outlineBtn}
          onPress={() => router.push('/(auth)/customer-signup')}
        >
          <Text style={[styles.outlineBtnText, { color: '#93C5FD' }]}>إنشاء حساب زبون</Text>
        </AppButton>

        <AppButton
          style={styles.ghostBtn}
          onPress={() => router.push('/(auth)/technician-signup')}
        >
          <Text style={styles.ghostBtnText}>تسجيل كفني</Text>
        </AppButton>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center' },
  road: {
    position: 'absolute',
    bottom: '28%',
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: 'rgba(229,184,75,0.35)',
  },
  bikeWrap: {
    position: 'absolute',
    top: '32%',
    alignItems: 'center',
  },
  bikeEmoji: { fontSize: 52 },
  bikeBadge: {
    position: 'absolute',
    right: -6,
    top: -4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E5B84B',
  },
  bikeIcon: { width: 14, height: 14 },
  brandBlock: {
    alignItems: 'center',
    marginTop: 40,
    paddingHorizontal: 24,
  },
  logoRing: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    borderWidth: 2,
    borderColor: 'rgba(229,184,75,0.5)',
  },
  logo: { width: 44, height: 44 },
  brandName: {
    fontFamily: 'Cairo-Bold',
    fontSize: 32,
    color: '#F8FAFC',
    textAlign: 'center',
  },
  slogan: {
    fontFamily: 'Cairo-Regular',
    fontSize: 14,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 6,
  },
  actions: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 48,
  },
  primaryBtn: {
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 12,
  },
  primaryBtnText: { color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 16 },
  outlineBtn: {
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    borderColor: 'rgba(147,197,253,0.6)',
    marginBottom: 8,
  },
  outlineBtnText: { fontFamily: 'Cairo-Bold', fontSize: 14 },
  ghostBtn: { paddingVertical: 12, alignItems: 'center' },
  ghostBtnText: { color: '#E5B84B', fontFamily: 'Cairo-Medium', fontSize: 14 },
});
