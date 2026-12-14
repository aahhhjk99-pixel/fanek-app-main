import React, { useEffect, useId, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

interface LiveTrackingMapProps {
  technicianLocation: { lat: number; lng: number } | null;
  customerLocation: { lat: number; lng: number } | null;
  technicianName?: string;
  orderStatus?: string;
}

declare global {
  interface Window {
    L?: any;
  }
}

let leafletLoading: Promise<void> | null = null;

function loadLeaflet(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.L) return Promise.resolve();
  if (leafletLoading) return leafletLoading;

  leafletLoading = new Promise((resolve, reject) => {
    const cssId = 'leaflet-css-fanek';
    if (!document.getElementById(cssId)) {
      const link = document.createElement('link');
      link.id = cssId;
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }

    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('leaflet_load_failed'));
    document.body.appendChild(script);
  });

  return leafletLoading;
}

/**
 * خريطة مضمّنة داخل التطبيق (Leaflet + OpenStreetMap tiles)
 * تتحدّث لحظياً مع موقع الفني بدون فتح تطبيق خارجي.
 */
export default function LiveTrackingMap({
  technicianLocation,
  customerLocation,
  technicianName,
  orderStatus,
}: LiveTrackingMapProps) {
  const reactId = useId().replace(/:/g, '');
  const mapDomId = `fanek-live-map-${reactId}`;
  const mapRef = useRef<any>(null);
  const techMarkerRef = useRef<any>(null);
  const customerMarkerRef = useRef<any>(null);
  const lineRef = useRef<any>(null);

  const statusLabel =
    orderStatus === 'en_route'
      ? `الفني ${technicianName || ''} يتحرك الآن — تابع حركته على الخريطة`
      : orderStatus === 'arrived'
        ? 'الفني وصل إلى موقعك'
        : orderStatus === 'in_progress'
          ? 'الفني في موقع الخدمة'
          : orderStatus === 'accepted'
            ? 'تم قبول الطلب — بانتظار انطلاق الفني'
            : 'بانتظار بث موقع الفني';

  useEffect(() => {
    let cancelled = false;

    const setup = async () => {
      try {
        await loadLeaflet();
        if (cancelled || !window.L) return;

        const el = document.getElementById(mapDomId);
        if (!el) return;

        if (!mapRef.current) {
          const center = technicianLocation || customerLocation || { lat: 32.8872, lng: 13.1913 };
          const map = window.L.map(mapDomId, {
            zoomControl: true,
            attributionControl: true,
          }).setView([center.lat, center.lng], 15);

          window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap',
          }).addTo(map);

          mapRef.current = map;
        }

        const map = mapRef.current;
        const L = window.L;

        // موقع الزبون (ثابت)
        if (customerLocation) {
          if (!customerMarkerRef.current) {
            customerMarkerRef.current = L.marker([customerLocation.lat, customerLocation.lng], {
              title: 'موقع الخدمة',
            })
              .addTo(map)
              .bindPopup('موقع الخدمة (الزبون)');
          } else {
            customerMarkerRef.current.setLatLng([customerLocation.lat, customerLocation.lng]);
          }
        }

        // موقع الفني (يتحرك)
        if (technicianLocation) {
          if (!techMarkerRef.current) {
            const icon = L.divIcon({
              className: 'fanek-tech-marker',
              html: `<div style="background:#2563EB;color:#fff;border-radius:999px;width:34px;height:34px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);font-size:16px;">🚗</div>`,
              iconSize: [34, 34],
              iconAnchor: [17, 17],
            });
            techMarkerRef.current = L.marker([technicianLocation.lat, technicianLocation.lng], {
              icon,
              title: technicianName || 'الفني',
            })
              .addTo(map)
              .bindPopup(`الفني: ${technicianName || 'متصل'}`);
          } else {
            techMarkerRef.current.setLatLng([technicianLocation.lat, technicianLocation.lng]);
          }
        }

        // خط بين الفني والزبون
        if (technicianLocation && customerLocation) {
          const latlngs = [
            [technicianLocation.lat, technicianLocation.lng],
            [customerLocation.lat, customerLocation.lng],
          ];
          if (!lineRef.current) {
            lineRef.current = L.polyline(latlngs, { color: '#2563EB', weight: 4, opacity: 0.85 }).addTo(map);
          } else {
            lineRef.current.setLatLngs(latlngs);
          }
          try {
            map.fitBounds(latlngs, { padding: [40, 40], maxZoom: 16 });
          } catch {
            map.setView([technicianLocation.lat, technicianLocation.lng], 15);
          }
        } else if (technicianLocation) {
          map.panTo([technicianLocation.lat, technicianLocation.lng]);
        } else if (customerLocation) {
          map.panTo([customerLocation.lat, customerLocation.lng]);
        }

        // إصلاح حجم الخريطة بعد الظهور
        setTimeout(() => map.invalidateSize(), 80);
      } catch (e) {
        console.warn('Live map setup failed', e);
      }
    };

    setup();
    return () => {
      cancelled = true;
    };
  }, [mapDomId, technicianLocation, customerLocation, technicianName]);

  useEffect(() => {
    return () => {
      try {
        if (mapRef.current) {
          mapRef.current.remove();
          mapRef.current = null;
          techMarkerRef.current = null;
          customerMarkerRef.current = null;
          lineRef.current = null;
        }
      } catch {
        // ignore
      }
    };
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>تتبع الفني داخل التطبيق</Text>
      <Text style={styles.status}>{statusLabel}</Text>
      <View style={styles.mapShell}>
        {/* حاوية الخريطة الحقيقية داخل الصفحة */}
        <div id={mapDomId} style={{ width: '100%', height: '100%', borderRadius: 12 }} />
      </View>
      <Text style={styles.hint}>
        {technicianLocation
          ? 'الموقع يتحدّث تلقائياً أثناء تحرّك الفني — لا حاجة لفتح تطبيق خارجي'
          : 'بانتظار بث موقع الفني... سيظهر على الخريطة فور انطلاقه'}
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
    height: 340,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#1E293B',
  },
  hint: { color: '#94A3B8', fontFamily: 'Cairo-Regular', fontSize: 12, textAlign: 'center', lineHeight: 18 },
  coordinate: { color: '#64748B', fontFamily: 'Cairo-Regular', fontSize: 11, textAlign: 'center' },
});
