import React, { useEffect, useId, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

interface LiveTrackingMapProps {
  technicianLocation: { lat: number; lng: number } | null;
  customerLocation: { lat: number; lng: number } | null;
  technicianName?: string;
  orderStatus?: string;
}

declare global {
  interface Window {
    google?: any;
    __fanekGoogleMapsPromise?: Promise<void>;
  }
}

const GOOGLE_KEY =
  (typeof process !== 'undefined' &&
    (process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || process.env.EXPO_PUBLIC_GOOGLE_MAPS_KEY)) ||
  '';

function loadGoogleMaps(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.google?.maps) return Promise.resolve();
  if (window.__fanekGoogleMapsPromise) return window.__fanekGoogleMapsPromise;

  window.__fanekGoogleMapsPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    // بدون مفتاح: نستخدم التضمين الرسمي لخرائط Google (iframe) — ليس OpenStreetMap
    if (!GOOGLE_KEY) {
      resolve();
      return;
    }
    script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_KEY}&language=ar`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('google_maps_load_failed'));
    document.body.appendChild(script);
  });

  return window.__fanekGoogleMapsPromise;
}

/**
 * خريطة Google داخل التطبيق:
 * - مع مفتاح API: خريطة تفاعلية + علامة سيارة تتحرك لحظياً
 * - بدون مفتاح: تضمين Google Maps رسمي داخل الصفحة يتحدّث مع موقع الفني
 */
export default function LiveTrackingMap({
  technicianLocation,
  customerLocation,
  technicianName,
  orderStatus,
}: LiveTrackingMapProps) {
  const reactId = useId().replace(/:/g, '');
  const mapDomId = `fanek-gmap-${reactId}`;
  const mapRef = useRef<any>(null);
  const techMarkerRef = useRef<any>(null);
  const customerMarkerRef = useRef<any>(null);
  const lineRef = useRef<any>(null);

  const statusLabel =
    orderStatus === 'en_route'
      ? `🚗 الفني ${technicianName || ''} في الطريق — شاهد حركته على الخريطة`
      : orderStatus === 'arrived'
        ? 'الفني وصل إلى موقعك'
        : orderStatus === 'in_progress'
          ? 'الفني في موقع الخدمة'
          : orderStatus === 'accepted'
            ? 'تم قبول الطلب — بانتظار انطلاق الفني'
            : 'بانتظار بث موقع الفني';

  // رابط تضمين Google (دائماً خرائط Google)
  const embedSrc = useMemo(() => {
    if (technicianLocation && customerLocation) {
      return `https://maps.google.com/maps?saddr=${technicianLocation.lat},${technicianLocation.lng}&daddr=${customerLocation.lat},${customerLocation.lng}&hl=ar&dirflg=d&output=embed`;
    }
    const c = technicianLocation || customerLocation;
    if (!c) return null;
    return `https://maps.google.com/maps?q=${c.lat},${c.lng}&hl=ar&z=16&output=embed`;
  }, [technicianLocation?.lat, technicianLocation?.lng, customerLocation?.lat, customerLocation?.lng]);

  // خريطة Google JS API عند توفر المفتاح
  useEffect(() => {
    if (!GOOGLE_KEY) return;
    let cancelled = false;

    const setup = async () => {
      try {
        await loadGoogleMaps();
        if (cancelled || !window.google?.maps) return;
        const el = document.getElementById(mapDomId);
        if (!el) return;

        const center = technicianLocation || customerLocation || { lat: 32.8872, lng: 13.1913 };

        if (!mapRef.current) {
          mapRef.current = new window.google.maps.Map(el, {
            center: { lat: center.lat, lng: center.lng },
            zoom: 15,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: true,
            zoomControl: true,
          });
        }

        const map = mapRef.current;

        // منزل الزبون
        if (customerLocation) {
          if (!customerMarkerRef.current) {
            customerMarkerRef.current = new window.google.maps.Marker({
              map,
              position: { lat: customerLocation.lat, lng: customerLocation.lng },
              title: 'موقع الخدمة',
              label: { text: '🏠', fontSize: '16px' },
            });
          } else {
            customerMarkerRef.current.setPosition({
              lat: customerLocation.lat,
              lng: customerLocation.lng,
            });
          }
        }

        // سيارة الفني
        if (technicianLocation) {
          if (!techMarkerRef.current) {
            techMarkerRef.current = new window.google.maps.Marker({
              map,
              position: { lat: technicianLocation.lat, lng: technicianLocation.lng },
              title: technicianName ? `الفني: ${technicianName}` : 'الفني',
              label: { text: '🚗', fontSize: '18px' },
            });
          } else {
            techMarkerRef.current.setPosition({
              lat: technicianLocation.lat,
              lng: technicianLocation.lng,
            });
          }
        }

        // خط الطريق
        if (technicianLocation && customerLocation) {
          const path = [
            { lat: technicianLocation.lat, lng: technicianLocation.lng },
            { lat: customerLocation.lat, lng: customerLocation.lng },
          ];
          if (!lineRef.current) {
            lineRef.current = new window.google.maps.Polyline({
              path,
              geodesic: true,
              strokeColor: '#2563EB',
              strokeOpacity: 0.9,
              strokeWeight: 4,
              map,
            });
          } else {
            lineRef.current.setPath(path);
          }
          const bounds = new window.google.maps.LatLngBounds();
          path.forEach((p) => bounds.extend(p));
          map.fitBounds(bounds, 48);
        } else if (technicianLocation) {
          map.panTo({ lat: technicianLocation.lat, lng: technicianLocation.lng });
        }
      } catch (e) {
        console.warn('Google Map setup failed', e);
      }
    };

    setup();
    return () => {
      cancelled = true;
    };
  }, [mapDomId, technicianLocation, customerLocation, technicianName]);

  // بدون مفتاح: Google embed داخل الصفحة + شارة سيارة
  if (!GOOGLE_KEY) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>خريطة Google — تتبع الفني</Text>
        <Text style={styles.status}>{statusLabel}</Text>
        <View style={styles.mapShell}>
          {embedSrc ? (
            <iframe
              key={embedSrc}
              title="Google Maps"
              src={embedSrc}
              style={styles.iframe as any}
              allowFullScreen
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          ) : (
            <View style={styles.placeholder}>
              <Text style={styles.placeholderText}>بانتظار موقع الفني...</Text>
            </View>
          )}
          {technicianLocation ? (
            <View style={styles.carBadge} pointerEvents="none">
              <Text style={styles.carBadgeText}>🚗 الفني يتحرك</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.hint}>
          الخريطة داخل التطبيق (Google). تتحدّث مع تحرّك الفني أثناء الطريق.
        </Text>
        {technicianLocation ? (
          <Text style={styles.coordinate}>
            آخر موقع: {technicianLocation.lat.toFixed(5)}, {technicianLocation.lng.toFixed(5)}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>خريطة Google — تتبع الفني</Text>
      <Text style={styles.status}>{statusLabel}</Text>
      <View style={styles.mapShell}>
        <div id={mapDomId} style={{ width: '100%', height: '100%' }} />
      </View>
      <Text style={styles.hint}>
        🚗 علامة السيارة تتحرك تلقائياً مع موقع الفني داخل التطبيق
      </Text>
      {technicianLocation ? (
        <Text style={styles.coordinate}>
          آخر موقع: {technicianLocation.lat.toFixed(5)}, {technicianLocation.lng.toFixed(5)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderRadius: 16,
    padding: 12,
    marginVertical: 12,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#2563EB',
    gap: 8,
  },
  title: { color: '#F8FAFC', fontFamily: 'Cairo-Bold', fontSize: 15, textAlign: 'center' },
  status: { color: '#38BDF8', fontFamily: 'Cairo-Medium', fontSize: 13, textAlign: 'center' },
  mapShell: {
    width: '100%',
    height: 360,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#1E293B',
    position: 'relative',
  },
  iframe: {
    width: '100%',
    height: '100%',
    borderWidth: 0,
  } as any,
  placeholder: {
    flex: 1,
    height: 360,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: { color: '#94A3B8', fontFamily: 'Cairo-Regular', fontSize: 13 },
  carBadge: {
    position: 'absolute',
    top: 10,
    alignSelf: 'center',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  carBadgeText: {
    backgroundColor: 'rgba(37,99,235,0.92)',
    color: '#fff',
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    fontFamily: 'Cairo-Bold',
    fontSize: 12,
  },
  hint: { color: '#94A3B8', fontFamily: 'Cairo-Regular', fontSize: 12, textAlign: 'center', lineHeight: 18 },
  coordinate: { color: '#64748B', fontFamily: 'Cairo-Regular', fontSize: 11, textAlign: 'center' },
});
