import React, { createElement, useMemo } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { distanceMeters, normalizeCoord } from '@/lib/geo';

type Coord = { lat: number; lng: number };

interface Props {
  technicianLocation: Coord | null;
  customerLocation: Coord | null;
  technicianName?: string;
  orderStatus?: string;
  viewerRole?: string;
}

function buildEmbedUrl(tech: Coord | null, customer: Coord | null): string | null {
  if (tech && customer) {
    return `https://maps.google.com/maps?saddr=${tech.lat},${tech.lng}&daddr=${customer.lat},${customer.lng}&hl=ar&dirflg=d&z=15&output=embed`;
  }
  const only = tech || customer;
  if (!only) return null;
  return `https://maps.google.com/maps?q=${only.lat},${only.lng}&hl=ar&z=16&output=embed`;
}

function statusLabel(status?: string, role?: string, name?: string): string {
  const isTech = role === 'technician';
  if (status === 'en_route') {
    return isTech ? 'أنت في الطريق إلى الزبون' : `🚗 الفني ${name || ''} في الطريق إليك`;
  }
  if (status === 'arrived') return isTech ? 'وصلت لموقع الزبون' : 'الفني وصل إلى موقعك';
  if (status === 'in_progress') return isTech ? 'أنت في موقع العمل' : 'الفني في موقع الخدمة';
  return 'تتبع مباشر';
}

/**
 * خريطة Google داخل التطبيق (تضمين رسمي) — بدون Leaflet حتى لا تنهار الصفحة.
 * السيارة/المسار تظهر عبر مسار Google بين الفني والزبون، مع مزامنة عند تغيّر الإحداثيات.
 */
export default function GoogleTrackingEmbed({
  technicianLocation,
  customerLocation,
  technicianName,
  orderStatus,
  viewerRole,
}: Props) {
  // تقريب بسيط لتقليل إعادة تحميل iframe مع كل متر
  const tech = useMemo(() => {
    if (!technicianLocation) return null;
    return normalizeCoord(technicianLocation.lat, technicianLocation.lng);
  }, [technicianLocation?.lat, technicianLocation?.lng]);

  const customer = useMemo(() => {
    if (!customerLocation) return null;
    return normalizeCoord(customerLocation.lat, customerLocation.lng);
  }, [customerLocation?.lat, customerLocation?.lng]);

  const roundedTech = useMemo(() => {
    if (!tech) return null;
    return {
      lat: Math.round(tech.lat * 20000) / 20000,
      lng: Math.round(tech.lng * 20000) / 20000,
    };
  }, [tech?.lat, tech?.lng]);

  const roundedCust = useMemo(() => {
    if (!customer) return null;
    return {
      lat: Math.round(customer.lat * 20000) / 20000,
      lng: Math.round(customer.lng * 20000) / 20000,
    };
  }, [customer?.lat, customer?.lng]);

  const meters = useMemo(() => {
    if (!tech || !customer) return null;
    return Math.round(distanceMeters(tech, customer));
  }, [tech?.lat, tech?.lng, customer?.lat, customer?.lng]);

  const embedUrl = useMemo(
    () => buildEmbedUrl(roundedTech, roundedCust),
    [roundedTech?.lat, roundedTech?.lng, roundedCust?.lat, roundedCust?.lng],
  );

  const openExternal = () => {
    if (tech && customer) {
      void Linking.openURL(
        `https://www.google.com/maps/dir/?api=1&origin=${tech.lat},${tech.lng}&destination=${customer.lat},${customer.lng}&travelmode=driving`,
      );
      return;
    }
    const c = customer || tech;
    if (c) void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}`);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.mapBox}>
        {embedUrl ? (
          Platform.OS === 'web' ? (
            createElement('iframe', {
              title: 'Google Maps tracking',
              src: embedUrl,
              style: { width: '100%', height: '100%', border: 0 },
              allowFullScreen: true,
              loading: 'lazy',
              referrerPolicy: 'no-referrer-when-downgrade',
            })
          ) : (
            <WebView
              source={{ uri: embedUrl }}
              style={styles.webview}
              startInLoadingState
              javaScriptEnabled
              domStorageEnabled
              setSupportMultipleWindows={false}
            />
          )
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>بانتظار إحداثيات التتبع...</Text>
          </View>
        )}

        <View style={styles.badge} pointerEvents="none">
          <Text style={styles.badgeText}>{statusLabel(orderStatus, viewerRole, technicianName)}</Text>
        </View>

        {technicianLocation ? (
          <View style={styles.carChip} pointerEvents="none">
            <Text style={styles.carChipText}>🚗 موقع الفني يتحدّث مباشرة</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.sheet}>
        <View style={styles.handle} />
        <Text style={styles.sheetTitle}>خرائط Google — تتبع حي</Text>
        {tech ? (
          <Text style={styles.meta}>
            🚗 الفني: {tech.lat.toFixed(5)}, {tech.lng.toFixed(5)}
          </Text>
        ) : (
          <Text style={styles.meta}>بانتظار بث موقع الفني بدقة عالية...</Text>
        )}
        {customer ? (
          <Text style={styles.meta}>
            📍 موقع الزبون: {customer.lat.toFixed(5)}, {customer.lng.toFixed(5)}
          </Text>
        ) : null}
        {meters != null ? (
          <Text style={styles.meta}>
            المسافة التقريبية: {meters < 1000 ? `${meters} م` : `${(meters / 1000).toFixed(2)} كم`}
            {meters < 80 ? ' · أنتما في نفس المنطقة تقريباً' : ''}
          </Text>
        ) : null}

        <Pressable style={styles.cta} onPress={openExternal}>
          <Text style={styles.ctaText}>
            {viewerRole === 'technician'
              ? 'فتح موقع الزبون في تطبيق خرائط Google'
              : 'فتح التتبع الكامل في خرائط Google'}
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
  mapBox: {
    height: 340,
    width: '100%',
    backgroundColor: '#0F172A',
    position: 'relative',
  },
  webview: { flex: 1, backgroundColor: '#0F172A' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: '#94A3B8', fontFamily: 'Cairo-Regular' },
  badge: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    left: 12,
    right: 12,
    alignItems: 'center',
  },
  badgeText: {
    backgroundColor: 'rgba(15,23,42,0.92)',
    color: '#F8FAFC',
    overflow: 'hidden',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    fontFamily: 'Cairo-Bold',
    fontSize: 13,
    textAlign: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  carChip: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
    alignItems: 'center',
  },
  carChipText: {
    backgroundColor: 'rgba(234,88,12,0.95)',
    color: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    fontFamily: 'Cairo-Bold',
    fontSize: 12,
    overflow: 'hidden',
  },
  sheet: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 16,
    backgroundColor: '#0B1220',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#334155',
    marginBottom: 10,
  },
  sheetTitle: {
    color: '#F8FAFC',
    fontFamily: 'Cairo-Bold',
    fontSize: 15,
    textAlign: 'center',
  },
  meta: {
    color: '#94A3B8',
    fontFamily: 'Cairo-Regular',
    fontSize: 11,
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
    fontSize: 13,
    textAlign: 'center',
  },
});
