import { useEffect, useRef, useState } from 'react';
import { Animated, Image, NativeScrollEvent, NativeSyntheticEvent, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

export type AdBanner = {
  id: string;
  title: string;
  image_url: string;
  target_category?: string | null;
  target_path?: string | null;
};

type Props = { banners: AdBanner[]; onPress?: (banner: AdBanner) => void };
const SIDE_MARGIN = 16;
const GAP = 10;
export function AdBannerCarousel({ banners, onPress }: Props) {
  const scrollRef = useRef<any>(null);
  const [index, setIndex] = useState(0);
  const looped = banners.length > 1 ? [banners[banners.length - 1], ...banners, banners[0]] : banners;
  const { width } = useWindowDimensions();
  const cardWidth = Math.max(240, Math.min(width - SIDE_MARGIN * 2, 760));
  const itemWidth = cardWidth + GAP;

  useEffect(() => {
    setIndex(0);
    if (banners.length > 1) setTimeout(() => scrollRef.current?.scrollTo({ x: itemWidth, animated: false }), 0);
  }, [banners.length, itemWidth]);

  useEffect(() => {
    if (banners.length < 2) return;
    const timer = setInterval(() => {
      scrollRef.current?.scrollTo({ x: itemWidth * (index + 2), animated: true });
    }, 4000);
    return () => clearInterval(timer);
  }, [banners.length, index, itemWidth]);

  if (!banners.length) return null;

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const raw = Math.round(event.nativeEvent.contentOffset.x / itemWidth) - (banners.length > 1 ? 1 : 0);
    const next = ((raw % banners.length) + banners.length) % banners.length;
    if (next !== index) setIndex(next);
  };

  const onMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (banners.length < 2) return;
    const raw = Math.round(event.nativeEvent.contentOffset.x / itemWidth);
    if (raw === 0) scrollRef.current?.scrollTo({ x: itemWidth * banners.length, animated: false });
    if (raw === banners.length + 1) scrollRef.current?.scrollTo({ x: itemWidth, animated: false });
  };

  return (
    <View style={styles.wrapper}>
      <Animated.ScrollView
        ref={scrollRef}
        horizontal
        snapToInterval={itemWidth}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
        onScroll={onScroll}
        onMomentumScrollEnd={onMomentumEnd}
        scrollEventThrottle={16}
      >
        {looped.map((banner, itemIndex) => (
          <Pressable key={`${banner.id}-${itemIndex}`} style={[styles.card, { width: cardWidth }]} onPress={() => onPress?.(banner)} accessibilityRole="button" accessibilityLabel={banner.title}>
            {banner.image_url ? <Image source={{ uri: banner.image_url }} style={styles.image} resizeMode="cover" /> : <View style={styles.fallback}><Image source={require('../assets/images/icon.png')} style={styles.fallbackIcon} /><Animated.Text style={styles.fallbackText}>FANEK</Animated.Text></View>}
          </Pressable>
        ))}
      </Animated.ScrollView>
      {banners.length > 1 && (
        <View style={styles.indicator}>
          {banners.map((banner, dotIndex) => <View key={banner.id} style={[styles.dot, dotIndex === index ? styles.activeDot : styles.inactiveDot]} />)}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginBottom: 20 },
  content: { paddingHorizontal: SIDE_MARGIN },
  card: { height: 168, marginRight: GAP, borderRadius: 16, overflow: 'hidden', backgroundColor: '#172033' },
  image: { width: '100%', height: '100%' },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  fallbackIcon: { width: 42, height: 42, borderRadius: 10 },
  fallbackText: { color: '#E5B84B', fontFamily: 'Cairo-Bold', fontSize: 14 },
  indicator: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 9 },
  dot: { height: 7, borderRadius: 5 },
  activeDot: { width: 24, backgroundColor: '#fff' },
  inactiveDot: { width: 7, backgroundColor: '#8b93a7' },
});
