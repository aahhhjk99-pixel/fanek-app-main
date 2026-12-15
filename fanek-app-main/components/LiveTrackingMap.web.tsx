import React, { createElement, useEffect, useId, useRef } from 'react';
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

/** خريطة مستقرة داخل التطبيق + سيارة فنيك */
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
  const mountedRef = useRef(true);

  const statusLabel =
    orderStatus === 'en_route'
      ? `🚗 الفني ${technicianName || ''} في الطريق إليك`
      : orderStatus === 'arrived'
        ? 'الفني وصل إلى موقع الخدمة'
        : orderStatus === 'in_progress'
          ? 'الفني في موقع العمل'
          : orderStatus === 'accepted'
            ? 'تم قبول الطلب — بانتظار انطلاق الفني'
            : 'بانتظار بث موقع الفني';

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;

    const setup = async () => {
      try {
        await loadLeaflet();
        if (cancelled || !mountedRef.current || !window.L) return;
        const el = document.getElementById(mapDomId);
        if (!el) return;

        const center =
          technicianLocation ||
          customerLocation || { lat: 32.8872, lng: 13.1913 };

        if (!mapRef.current) {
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

        if (customerLocation) {
          if (!customerMarkerRef.current) {
            const homeIcon = L.divIcon({
              className: 'fanek-home-marker',
              html: `<div style="background:#1E3A5F;color:#D4AF37;border-radius:12px;width:36px;height:36px;display:flex;align-items:center;justify-content:center;border:2px solid #D4AF37;box-shadow:0 2px 8px rgba(0,0,0,.4);font-size:16px;">🏠</div>`,
              iconSize: [36, 36],
              iconAnchor: [18, 18],
            });
            customerMarkerRef.current = L.marker([customerLocation.lat, customerLocation.lng], {
              icon: homeIcon,
              title: 'موقع الخدمة',
            })
              .addTo(map)
              .bindPopup('موقع الخدمة (الزبون)');
          } else {
            customerMarkerRef.current.setLatLng([customerLocation.lat, customerLocation.lng]);
          }
        }

        if (technicianLocation) {
          if (!techMarkerRef.current) {
            // سيارة بألوان فنيك: أزرق + ذهبي
            const carIcon = L.divIcon({
              className: 'fanek-car-marker',
              html: `<div style="background:linear-gradient(135deg,#1D4ED8,#2563EB);color:#D4AF37;border-radius:999px;width:42px;height:42px;display:flex;align-items:center;justify-content:center;border:3px solid #D4AF37;box-shadow:0 3px 12px rgba(37,99,235,.55);font-size:20px;">🚗</div>`,
              iconSize: [42, 42],
              iconAnchor: [21, 21],
            });
            techMarkerRef.current = L.marker([technicianLocation.lat, technicianLocation.lng], {
              icon: carIcon,
              title: technicianName || 'الفني',
            })
              .addTo(map)
              .bindPopup(`الفني: ${technicianName || 'متصل'}`);
          } else {
            techMarkerRef.current.setLatLng([technicianLocation.lat, technicianLocation.lng]);
          }
        }

        if (technicianLocation && customerLocation) {
          const latlngs = [
            [technicianLocation.lat, technicianLocation.lng],
            [customerLocation.lat, customerLocation.lng],
          ];
          if (!lineRef.current) {
            lineRef.current = L.polyline(latlngs, {
              color: '#2563EB',
              weight: 4,
              opacity: 0.9,
            }).addTo(map);
          } else {
            lineRef.current.setLatLngs(latlngs);
          }
          try {
            map.fitBounds(latlngs, { padding: [48, 48], maxZoom: 16 });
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
        }, 120);
      } catch (e) {
        console.warn('Live map setup failed', e);
      }
    };

    setup();
    return () => {
      cancelled = true;
    };
  }, [mapDomId, technicianLocation?.lat, technicianLocation?.lng, customerLocation?.lat, customerLocation?.lng, technicianName]);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      try {
        mapRef.current?.off?.();
        mapRef.current?.remove?.();
      } catch {
        /* ignore */
      }
      mapRef.current = null;
      techMarkerRef.current = null;
      customerMarkerRef.current = null;
      lineRef.current = null;
    };
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>تتبع الفني — سيارة فنيك</Text>
      <Text style={styles.status}>{statusLabel}</Text>
      <View style={styles.mapShell}>
        {createElement('div', {
          id: mapDomId,
          style: { width: '100%', height: '100%', borderRadius: 12 },
        })}
      </View>
      <Text style={styles.hint}>
        🏠 موقع الخدمة من عنوان الطلب · 🚗 موقع الفني الحي من جهازه
      </Text>
      {technicianLocation && Number.isFinite(technicianLocation.lat) && Number.isFinite(technicianLocation.lng) ? (
        <Text style={styles.coordinate}>
          الفني: {Number(technicianLocation.lat).toFixed(5)}, {Number(technicianLocation.lng).toFixed(5)}
        </Text>
      ) : null}
      {customerLocation && Number.isFinite(customerLocation.lat) && Number.isFinite(customerLocation.lng) ? (
        <Text style={styles.coordinate}>
          الخدمة: {Number(customerLocation.lat).toFixed(5)}, {Number(customerLocation.lng).toFixed(5)}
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
    borderColor: '#D4AF37',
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
  },
  hint: {
    color: '#94A3B8',
    fontFamily: 'Cairo-Regular',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  coordinate: { color: '#64748B', fontFamily: 'Cairo-Regular', fontSize: 11, textAlign: 'center' },
});
