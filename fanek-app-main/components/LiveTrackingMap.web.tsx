import React, { useMemo } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

interface LiveTrackingMapProps {
  technicianLocation: { lat: number; lng: number } | null;
  customerLocation: { lat: number; lng: number } | null;
  technicianName?: string;
  orderStatus?: string;
}

/** خريطة ويب مبنية على Google Maps (تضمين + رابط) */
export default function LiveTrackingMap({
  technicianLocation,
  customerLocation,
  technicianName,
  orderStatus,
}: LiveTrackingMapProps) {
  const center = technicianLocation || customerLocation;

  const embedUrl = useMemo(() => {
    if (technicianLocation && customerLocation) {
      // مسار بين الفني والزبون
      return `https://maps.google.com/maps?saddr=${technicianLocation.lat},${technicianLocation.lng}&daddr=${customerLocation.lat},${customerLocation.lng}&hl=ar&dirflg=d&output=embed`;
    }
    if (center) {
      return `https://maps.google.com/maps?q=${center.lat},${center.lng}&hl=ar&z=16&output=embed`;
    }
    return null;
  }, [technicianLocation, customerLocation, center]);

  const openUrl = useMemo(() => {
    if (technicianLocation && customerLocation) {
      return `https://www.google.com/maps/dir/?api=1&origin=${technicianLocation.lat},${technicianLocation.lng}&destination=${customerLocation.lat},${customerLocation.lng}&travelmode=driving`;
    }
    if (center) {
      return `https://www.google.com/maps/search/?api=1&query=${center.lat},${center.lng}`;
    }
    return null;
  }, [technicianLocation, customerLocation, center]);

  const statusLabel =
    orderStatus === 'en_route'
      ? `الفني ${technicianName || ''} في الطريق إليك`
      : orderStatus === 'arrived'
        ? 'الفني وصل إلى الموقع'
        : orderStatus === 'in_progress'
          ? 'الفني يعمل الآن'
          : 'بانتظار تحديث موقع الفني';

  return (
    <View style={styles.container}>
      <Text style={styles.title}>التتبع المباشر — خرائط Google</Text>
      <Text style={styles.status}>{statusLabel}</Text>

      {embedUrl ? (
        // eslint-disable-next-line react/no-unknown-property
        <iframe
          title="Google Map"
          src={embedUrl}
          style={styles.iframe as any}
          allowFullScreen
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      ) : (
        <View style={styles.placeholder}>
          <Text style={styles.placeholderText}>لم يتوفر موقع للعرض بعد</Text>
        </View>
      )}

      {technicianLocation ? (
        <Text style={styles.coordinate}>
          موقع الفني: {technicianLocation.lat.toFixed(5)}, {technicianLocation.lng.toFixed(5)}
        </Text>
      ) : null}
      {customerLocation ? (
        <Text style={styles.coordinate}>
          موقع الخدمة: {customerLocation.lat.toFixed(5)}, {customerLocation.lng.toFixed(5)}
        </Text>
      ) : null}

      {openUrl ? (
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(openUrl)} style={styles.button}>
          <Text style={styles.buttonText}>فتح في Google Maps</Text>
        </Pressable>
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
  iframe: {
    width: '100%',
    height: 260,
    border: 0,
    borderRadius: 12,
  } as any,
  placeholder: {
    height: 180,
    borderRadius: 12,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: { color: '#94A3B8', fontFamily: 'Cairo-Regular', fontSize: 13 },
  coordinate: { color: '#94A3B8', fontFamily: 'Cairo-Regular', fontSize: 11, textAlign: 'center' },
  button: {
    marginTop: 4,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#2563EB',
    alignSelf: 'center',
  },
  buttonText: { color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 13 },
});
