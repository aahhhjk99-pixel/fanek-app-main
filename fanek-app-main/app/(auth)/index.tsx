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
  Platform,
} from 'react-native';
import { AppButton } from '@/components/AppButton';
import { LinearGradient } from 'expo-linear-gradient';
import { BRAND_NAME } from '@/lib/constants';
import { useTheme } from '@/lib/theme-context';
import { useAuth } from '@/lib/auth';

const { width: W, height: H } = Dimensions.get('window');

/**
 * شاشة ترحيب بمستوى تطبيقات عالمية:
 * دراجة تقطع الشاشة → توقف → انكشاف الشعار والنصوص → أزرار متتابعة
 */
export default function WelcomeScreen() {
  const { mode } = useTheme();
  const auth = useAuth();
  const session = auth?.session;
  const loading = auth?.loading;

  const bikeX = useRef(new Animated.Value(-120)).current;
  const bikeY = useRef(new Animated.Value(0)).current;
  const bikeScale = useRef(new Animated.Value(0.92)).current;
  const bikeOpacity = useRef(new Animated.Value(1)).current;
  const trailOpacity = useRef(new Animated.Value(0)).current;

  const ringScale = useRef(new Animated.Value(0.4)).current;
  const ringOpacity = useRef(new Animated.Value(0)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.6)).current;

  const titleY = useRef(new Animated.Value(18)).current;
  const titleOpacity = useRef(new Animated.Value(0)).current;
  const sloganOpacity = useRef(new Animated.Value(0)).current;
  const lineWidth = useRef(new Animated.Value(0)).current;

  const actionsOpacity = useRef(new Animated.Value(0)).current;
  const actionsY = useRef(new Animated.Value(28)).current;

  const glow = useRef(new Animated.Value(0.35)).current;
  const roadDash = useRef(new Animated.Value(0)).current;

  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!loading && session) router.replace('/(tabs)');
  }, [session, loading]);

  useEffect(() => {
    // نبض ضوء الخلفية
    Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 0.7, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0.35, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    ).start();

    // خطوط الطريق
    Animated.loop(
      Animated.timing(roadDash, {
        toValue: 1,
        duration: 1200,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    ).start();

    // مسار الدراجة
    const bounce = Animated.loop(
      Animated.sequence([
        Animated.timing(bikeY, { toValue: -5, duration: 160, useNativeDriver: true }),
        Animated.timing(bikeY, { toValue: 0, duration: 160, useNativeDriver: true }),
      ])
    );
    bounce.start();

    Animated.timing(trailOpacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();

    Animated.parallel([
      Animated.timing(bikeX, {
        toValue: W * 0.5 - 48,
        duration: 1700,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }),
      Animated.timing(bikeScale, {
        toValue: 1.08,
        duration: 1700,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      bounce.stop();
      // اختفاء الدراجة بلطف وانكشاف الشعار
      Animated.parallel([
        Animated.timing(bikeOpacity, { toValue: 0, duration: 320, useNativeDriver: true }),
        Animated.timing(trailOpacity, { toValue: 0, duration: 320, useNativeDriver: true }),
        Animated.timing(ringOpacity, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.spring(ringScale, { toValue: 1, friction: 6, tension: 48, useNativeDriver: true }),
        Animated.timing(logoOpacity, { toValue: 1, duration: 450, useNativeDriver: true }),
        Animated.spring(logoScale, { toValue: 1, friction: 7, tension: 50, useNativeDriver: true }),
      ]).start(() => {
        Animated.stagger(120, [
          Animated.parallel([
            Animated.timing(titleOpacity, { toValue: 1, duration: 380, useNativeDriver: true }),
            Animated.timing(titleY, { toValue: 0, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          ]),
          Animated.timing(sloganOpacity, { toValue: 1, duration: 360, useNativeDriver: true }),
          Animated.timing(lineWidth, { toValue: 1, duration: 420, useNativeDriver: false }),
          Animated.parallel([
            Animated.timing(actionsOpacity, { toValue: 1, duration: 420, useNativeDriver: true }),
            Animated.spring(actionsY, { toValue: 0, friction: 9, tension: 55, useNativeDriver: true }),
          ]),
        ]).start(() => setReady(true));
      });
    });
  }, []);

  const dashTranslate = roadDash.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 28],
  });

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />

      {/* خلفية متعددة الطبقات */}
      <LinearGradient
        colors={['#050816', '#0B1224', '#0F1B3D', '#1E3A8A']}
        locations={[0, 0.35, 0.7, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View style={[styles.glowOrb, { opacity: glow }]} pointerEvents="none" />
      <View style={styles.glowOrbGold} pointerEvents="none" />

      {/* طريق */}
      <View style={styles.road}>
        <View style={styles.roadEdge} />
        <Animated.View style={[styles.roadDashes, { transform: [{ translateX: dashTranslate }] }]}>
          {Array.from({ length: 14 }).map((_, i) => (
            <View key={i} style={styles.dash} />
          ))}
        </Animated.View>
        <View style={[styles.roadEdge, styles.roadEdgeBottom]} />
      </View>

      {/* أثر الدراجة */}
      <Animated.View
        style={[
          styles.trail,
          {
            opacity: trailOpacity,
            transform: [{ translateX: bikeX }],
          },
        ]}
        pointerEvents="none"
      />

      {/* دراجة */}
      <Animated.View
        style={[
          styles.bikeWrap,
          {
            opacity: bikeOpacity,
            transform: [
              { translateX: bikeX },
              { translateY: bikeY },
              { scale: bikeScale },
            ],
          },
        ]}
      >
        <Text style={styles.bikeEmoji}>🏍️</Text>
      </Animated.View>

      {/* الشعار */}
      <View style={styles.brandCenter} pointerEvents="none">
        <Animated.View
          style={[
            styles.ringOuter,
            { opacity: ringOpacity, transform: [{ scale: ringScale }] },
          ]}
        >
          <View style={styles.ringInner}>
            <Animated.View style={{ opacity: logoOpacity, transform: [{ scale: logoScale }] }}>
              <Image
                source={require('../../assets/images/icon.png')}
                style={styles.logo}
                resizeMode="contain"
              />
            </Animated.View>
          </View>
        </Animated.View>

        <Animated.View style={{ opacity: titleOpacity, transform: [{ translateY: titleY }] }}>
          <Text style={styles.brandName}>{BRAND_NAME}</Text>
        </Animated.View>

        <Animated.View style={{ opacity: sloganOpacity }}>
          <Text style={styles.slogan}>فنيون محترفون يصلون لباب بيتك</Text>
        </Animated.View>

        <Animated.View
          style={[
            styles.goldLine,
            {
              transform: [
                {
                  scaleX: lineWidth,
                },
              ],
            },
          ]}
        />
      </View>

      {/* الأزرار */}
      <Animated.View
        style={[
          styles.actions,
          {
            opacity: actionsOpacity,
            transform: [{ translateY: actionsY }],
          },
        ]}
        pointerEvents={ready ? 'auto' : 'none'}
      >
        <AppButton
          variant="primary"
          style={styles.primaryBtn}
          onPress={() => router.push('/(auth)/login')}
          accessibilityLabel="تسجيل الدخول"
        >
          <LinearGradient
            colors={['#3B82F6', '#2563EB', '#1D4ED8']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.primaryGradient}
          >
            <Text style={styles.primaryBtnText}>تسجيل الدخول</Text>
          </LinearGradient>
        </AppButton>

        <AppButton
          style={styles.secondaryBtn}
          onPress={() => router.push('/(auth)/customer-signup')}
        >
          <Text style={styles.secondaryBtnText}>إنشاء حساب زبون</Text>
        </AppButton>

        <AppButton
          style={styles.ghostBtn}
          onPress={() => router.push('/(auth)/technician-signup')}
        >
          <Text style={styles.ghostBtnText}>تسجيل كفني</Text>
        </AppButton>

        <Text style={styles.footerNote}>منصة صيانة منزلية موثوقة في ليبيا</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#050816',
  },
  glowOrb: {
    position: 'absolute',
    top: H * 0.16,
    alignSelf: 'center',
    width: W * 0.58,
    height: W * 0.58,
    borderRadius: W,
    backgroundColor: 'rgba(37, 99, 235, 0.14)',
  },
  glowOrbGold: {
    position: 'absolute',
    bottom: H * 0.22,
    right: -W * 0.12,
    width: W * 0.38,
    height: W * 0.38,
    borderRadius: W,
    backgroundColor: 'rgba(229, 184, 75, 0.07)',
  },
  road: {
    position: 'absolute',
    bottom: H * 0.38,
    left: 0,
    right: 0,
    height: 22,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  roadEdge: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: 'rgba(229, 184, 75, 0.45)',
  },
  roadEdgeBottom: {
    top: undefined,
    bottom: 0,
  },
  roadDashes: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingLeft: 8,
  },
  dash: {
    width: 22,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(248, 250, 252, 0.35)',
  },
  trail: {
    position: 'absolute',
    top: H * 0.28 + 28,
    width: 56,
    height: 4,
    marginLeft: -40,
    borderRadius: 4,
    backgroundColor: 'rgba(56, 189, 248, 0.35)',
  },
  bikeWrap: {
    position: 'absolute',
    top: H * 0.26,
    width: 96,
    alignItems: 'center',
  },
  bikeEmoji: {
    fontSize: 64,
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowOffset: { width: 0, height: 4 },
    textShadowRadius: 8,
  },
  brandCenter: {
    position: 'absolute',
    top: H * 0.22,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  ringOuter: {
    width: 118,
    height: 118,
    borderRadius: 59,
    borderWidth: 2,
    borderColor: 'rgba(229, 184, 75, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10, 14, 23, 0.55)',
    marginBottom: 18,
    ...Platform.select({
      ios: {
        shadowColor: '#E5B84B',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.45,
        shadowRadius: 16,
      },
      android: { elevation: 10 },
    }),
  },
  ringInner: {
    width: 98,
    height: 98,
    borderRadius: 49,
    backgroundColor: '#0A0E17',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  logo: {
    width: 64,
    height: 64,
    borderRadius: 16,
  },
  brandName: {
    fontFamily: 'Cairo-Bold',
    fontSize: 40,
    color: '#F8FAFC',
    letterSpacing: 1,
    textAlign: 'center',
  },
  slogan: {
    marginTop: 8,
    fontFamily: 'Cairo-Regular',
    fontSize: 15,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 24,
  },
  goldLine: {
    marginTop: 16,
    height: 2,
    width: 72,
    borderRadius: 2,
    backgroundColor: '#E5B84B',
  },
  actions: {
    position: 'absolute',
    left: 22,
    right: 22,
    bottom: Platform.OS === 'ios' ? 44 : 32,
  },
  primaryBtn: {
    borderRadius: 18,
    overflow: 'hidden',
    marginBottom: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#2563EB',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.35,
        shadowRadius: 14,
      },
      android: { elevation: 8 },
    }),
  },
  primaryGradient: {
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
  },
  primaryBtnText: {
    color: '#fff',
    fontFamily: 'Cairo-Bold',
    fontSize: 17,
  },
  secondaryBtn: {
    borderRadius: 18,
    paddingVertical: 15,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(147, 197, 253, 0.55)',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    marginBottom: 10,
  },
  secondaryBtnText: {
    color: '#DBEAFE',
    fontFamily: 'Cairo-Bold',
    fontSize: 15,
  },
  ghostBtn: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  ghostBtnText: {
    color: '#E5B84B',
    fontFamily: 'Cairo-SemiBold',
    fontSize: 15,
  },
  footerNote: {
    marginTop: 10,
    textAlign: 'center',
    fontFamily: 'Cairo-Regular',
    fontSize: 11,
    color: 'rgba(148, 163, 184, 0.75)',
  },
});
