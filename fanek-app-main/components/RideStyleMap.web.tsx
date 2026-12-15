import React, { createElement, useEffect, useId, useRef } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

type Coord = { lat: number; lng: number };

interface Props {
  technicianLocation: Coord | null;
  customerLocation: Coord | null;
  technicianName?: string;
  orderStatus?: string;
  /** customer | technician — يغيّر نص الزر */
  viewerRole?: 'customer' | 'technician' | string;
}

declare global {
  interface Window {
    L?: any;
  }
}

let leafletPromise: Promise<void> | null = null;

function loadLeaflet(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.L) return Promise.resolve();
  if (leafletPromise) return leafletPromise;
  leafletPromise = new Promise((resolve, reject) => {
    if (!document.getElementById('leaflet-css-fanek')) {
      const link = document.createElement('link');
      link.id = 'leaflet-css-fanek';
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('leaflet_failed'));
    document.body.appendChild(script);
  });
  return leafletPromise;
}

function statusTitle(status?: string): string {
  if (status === 'en_route') return 'في الطريق';
  if (status === 'arrived') return 'وصل الفني';
  if (status === 'in_progress') return 'جاري العمل';
  return 'التتبع';
}

/**
 * خريطة بأسلوب تطبيقات التوصيل (داكنة + سيارة + نقطة الزبون)
 * معزولة قدر الإمكان عن انهيار الواجهة.
 */
export default function RideStyleMap({
  technicianLocation,
  customerLocation,
  technicianName,
  orderStatus,
  viewerRole = 'customer',
}: Props) {
  const reactId = useId().replace(/:/g, '');
  const mapDomId = `fanek-ride-map-${reactId}`;
  const mapRef = useRef<any>(null);
  const techRef = useRef<any>(null);
  const custRef = useRef<any>(null);
  const lineRef = useRef<any>(null);
  const [failed, setFailed] = React.useState(false);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      try {
        await loadLeaflet();
        if (cancelled || !window.L) return;
        const el = document.getElementById(mapDomId);
        if (!el) return;

        const center =
          technicianLocation ||
          customerLocation || { lat: 32.8872, lng: 13.1913 };

        if (!mapRef.current) {
          const map = window.L.map(mapDomId, {
            zoomControl: false,
            attributionControl: false,
          }).setView([center.lat, center.lng], 15);

          // بلاط داكن شبيه بتطبيقات التوصيل
          window.L.tileLayer(
            'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
            { maxZoom: 20, subdomains: 'abcd' },
          ).addTo(map);

          mapRef.current = map;
        }

        const L = window.L;
        const map = mapRef.current;

        if (customerLocation) {
          const homeIcon = L.divIcon({
            className: '',
            html: `<div style="width:44px;height:44px;border-radius:22px;background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(0,0,0,.45);border:3px solid #2563EB;"><div style="width:14px;height:14px;border-radius:7px;background:#2563EB;"></div></div>`,
            iconSize: [44, 44],
            iconAnchor: [22, 22],
          });
          if (!custRef.current) {
            custRef.current = L.marker([customerLocation.lat, customerLocation.lng], {
              icon: homeIcon,
              zIndexOffset: 500,
            }).addTo(map);
          } else {
            custRef.current.setLatLng([customerLocation.lat, customerLocation.lng]);
          }
        }

        if (technicianLocation) {
          // سيارة فنيك (برتقالي/ذهبي على خلفية داكنة)
          const carIcon = L.divIcon({
            className: '',
            html: `<div style="width:48px;height:48px;border-radius:16px;background:linear-gradient(135deg,#F97316,#EA580C);display:flex;align-items:center;justify-content:center;box-shadow:0 6px 16px rgba(249,115,22,.55);border:2px solid #FDE68A;font-size:22px;">🚗</div>`,
            iconSize: [48, 48],
            iconAnchor: [24, 24],
          });
          if (!techRef.current) {
            techRef.current = L.marker([technicianLocation.lat, technicianLocation.lng], {
              icon: carIcon,
              zIndexOffset: 900,
            }).addTo(map);
          } else {
            techRef.current.setLatLng([technicianLocation.lat, technicianLocation.lng]);
          }
        }

        if (technicianLocation && customerLocation) {
          const path = [
            [technicianLocation.lat, technicianLocation.lng],
            [customerLocation.lat, customerLocation.lng],
          ];
          if (!lineRef.current) {
            lineRef.current = L.polyline(path, {
              color: '#38BDF8',
              weight: 5,
              opacity: 0.9,
              dashArray: '8 10',
            }).addTo(map);
          } else {
            lineRef.current.setLatLngs(path);
          }
          try {
            map.fitBounds(path, { padding: [56, 56], maxZoom: 16 });
          } catch {
            map.panTo([technicianLocation.lat, technicianLocation.lng]);
          }
        } else if (technicianLocation) {
          map.panTo([technicianLocation.lat, technicianLocation.lng]);
        } else if (customerLocation) {
          map.panTo([customerLocation.lat, customerLocation.lng]);
        }

        setTimeout(() => {
          try {
            map.invalidateSize();
          } catch {
            /* ignore */
          }
        }, 150);
      } catch (e) {
        console.warn('RideStyleMap failed', e);
        if (!cancelled) setFailed(true);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [
    mapDomId,
    technicianLocation?.lat,
    technicianLocation?.lng,
    customerLocation?.lat,
    customerLocation?.lng,
  ]);

  useEffect(() => {
    return () => {
      try {
        mapRef.current?.off?.();
        mapRef.current?.remove?.();
      } catch {
        /* ignore */
      }
      mapRef.current = null;
      techRef.current = null;
      custRef.current = null;
      lineRef.current = null;
    };
  }, []);

  const openGoogle = () => {
    if (customerLocation && technicianLocation) {
      const url = `https://www.google.com/maps/dir/?api=1&origin=${technicianLocation.lat},${technicianLocation.lng}&destination=${customerLocation.lat},${customerLocation.lng}&travelmode=driving`;
      void Linking.openURL(url);
      return;
    }
    const c = customerLocation || technicianLocation;
    if (!c) return;
    void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}`);
  };

  const roleIsTech = viewerRole === 'technician';

  return (
    <View style={styles.wrap}>
      <View style={styles.mapCard}>
        {failed ? (
          <View style={styles.fallback}>
            <Text style={styles.fallbackText}>تعذر تحميل الخريطة داخل التطبيق</Text>
          </View>
        ) : (
          createElement('div', {
            id: mapDomId,
            style: { width: '100%', height: '100%' },
          })
        )}

        {/* شارة الحالة أعلى الخريطة */}
        <View style={styles.topBadge} pointerEvents="none">
          <View style={styles.topBadgeInner}>
            <Text style={styles.topBadgeText}>{statusTitle(orderStatus)}</Text>
          </View>
        </View>
      </View>

      {/* شريط سفلي بأسلوب تطبيقات الرحلات */}
      <View style={styles.sheet}>
        <View style={styles.sheetHandle} />
        <Text style={styles.sheetTitle}>
          {orderStatus === 'en_route'
            ? roleIsTech
              ? 'أنت في الطريق إلى الزبون'
              : `الفني ${technicianName || ''} في الطريق`
            : orderStatus === 'arrived'
              ? roleIsTech
                ? 'وصلت إلى موقع الزبون'
                : 'الفني وصل'
              : roleIsTech
                ? 'أنت في موقع العمل'
                : 'الفني في موقع الخدمة'}
        </Text>
        {technicianLocation ? (
          <Text style={styles.sheetSub}>
            🚗 {Number(technicianLocation.lat).toFixed(4)}, {Number(technicianLocation.lng).toFixed(4)}
          </Text>
        ) : (
          <Text style={styles.sheetSub}>بانتظار موقع الفني...</Text>
        )}

        <Pressable style={styles.cta} onPress={openGoogle}>
          <Text style={styles.ctaText}>
            {roleIsTech ? 'فتح موقع الزبون في خرائط Google' : 'فتح التتبع في خرائط Google'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginVertical: 12,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#1E293B',
    backgroundColor: '#0B1220',
  },
  mapCard: {
    height: 320,
    width: '100%',
    backgroundColor: '#0F172A',
    position: 'relative',
  },
  fallback: {
    flex: 1,
    height: 320,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  fallbackText: { color: '#94A3B8', fontFamily: 'Cairo-Regular', textAlign: 'center' },
  topBadge: {
    position: 'absolute',
    top: 12,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  topBadgeInner: {
    backgroundColor: 'rgba(15,23,42,0.92)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  topBadgeText: { color: '#F8FAFC', fontFamily: 'Cairo-Bold', fontSize: 13 },
  sheet: {
    backgroundColor: '#0B1220',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#334155',
    marginBottom: 10,
  },
  sheetTitle: {
    color: '#F8FAFC',
    fontFamily: 'Cairo-Bold',
    fontSize: 16,
    textAlign: 'center',
  },
  sheetSub: {
    color: '#94A3B8',
    fontFamily: 'Cairo-Regular',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
  },
  cta: {
    marginTop: 12,
    backgroundColor: '#F97316',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  ctaText: {
    color: '#fff',
    fontFamily: 'Cairo-Bold',
    fontSize: 14,
  },
});
