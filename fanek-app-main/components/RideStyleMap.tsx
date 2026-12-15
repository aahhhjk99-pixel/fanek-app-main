import React from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, PROVIDER_DEFAULT } from 'react-native-maps';
import { Car, User } from 'lucide-react-native';

type Coord = { lat: number; lng: number };

interface Props {
  technicianLocation: Coord | null;
  customerLocation: Coord | null;
  technicianName?: string;
  orderStatus?: string;
  viewerRole?: 'customer' | 'technician' | string;
}

function statusTitle(status?: string): string {
  if (status === 'en_route') return 'في الطريق';
  if (status === 'arrived') return 'وصل الفني';
  if (status === 'in_progress') return 'جاري العمل';
  return 'التتبع';
}

export default function RideStyleMap({
  technicianLocation,
  customerLocation,
  technicianName,
  orderStatus,
  viewerRole = 'customer',
}: Props) {
  const hasTech =
    !!technicianLocation &&
    Number.isFinite(technicianLocation.lat) &&
    Number.isFinite(technicianLocation.lng);
  const hasCust =
    !!customerLocation &&
    Number.isFinite(customerLocation.lat) &&
    Number.isFinite(customerLocation.lng);

  const center = hasTech
    ? technicianLocation!
    : hasCust
      ? customerLocation!
      : { lat: 32.8872, lng: 13.1913 };

  const openGoogle = () => {
    if (hasCust && hasTech) {
      void Linking.openURL(
        `https://www.google.com/maps/dir/?api=1&origin=${technicianLocation!.lat},${technicianLocation!.lng}&destination=${customerLocation!.lat},${customerLocation!.lng}&travelmode=driving`,
      );
      return;
    }
    const c = hasCust ? customerLocation! : hasTech ? technicianLocation! : null;
    if (!c) return;
    void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}`);
  };

  const roleIsTech = viewerRole === 'technician';

  return (
    <View style={styles.wrap}>
      <View style={styles.mapCard}>
        <MapView
          style={StyleSheet.absoluteFill}
          provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : PROVIDER_DEFAULT}
          initialRegion={{
            latitude: center.lat,
            longitude: center.lng,
            latitudeDelta: 0.04,
            longitudeDelta: 0.04,
          }}
          region={
            hasTech
              ? {
                  latitude: technicianLocation!.lat,
                  longitude: technicianLocation!.lng,
                  latitudeDelta: 0.04,
                  longitudeDelta: 0.04,
                }
              : undefined
          }
          customMapStyle={darkMapStyle as any}
          showsUserLocation={false}
          showsMyLocationButton={false}
        >
          {hasCust ? (
            <Marker
              coordinate={{
                latitude: customerLocation!.lat,
                longitude: customerLocation!.lng,
              }}
              title="موقع الزبون"
            >
              <View style={styles.customerPin}>
                <User color="#2563EB" size={18} />
              </View>
            </Marker>
          ) : null}
          {hasTech ? (
            <Marker
              coordinate={{
                latitude: technicianLocation!.lat,
                longitude: technicianLocation!.lng,
              }}
              title={technicianName || 'الفني'}
            >
              <View style={styles.carPin}>
                <Car color="#FDE68A" size={20} />
              </View>
            </Marker>
          ) : null}
          {hasTech && hasCust ? (
            <Polyline
              coordinates={[
                { latitude: technicianLocation!.lat, longitude: technicianLocation!.lng },
                { latitude: customerLocation!.lat, longitude: customerLocation!.lng },
              ]}
              strokeColor="#38BDF8"
              strokeWidth={4}
              lineDashPattern={[8, 10]}
            />
          ) : null}
        </MapView>

        <View style={styles.topBadge} pointerEvents="none">
          <View style={styles.topBadgeInner}>
            <Text style={styles.topBadgeText}>{statusTitle(orderStatus)}</Text>
          </View>
        </View>
      </View>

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
        <Pressable style={styles.cta} onPress={openGoogle}>
          <Text style={styles.ctaText}>
            {roleIsTech ? 'فتح موقع الزبون في خرائط Google' : 'فتح التتبع في خرائط Google'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const darkMapStyle = [
  { elementType: 'geometry', stylers: [{ color: '#1d2c4d' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8ec3b9' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#1a3646' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#304a7d' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0e1626' }] },
];

const styles = StyleSheet.create({
  wrap: {
    marginVertical: 12,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#1E293B',
    backgroundColor: '#0B1220',
  },
  mapCard: { height: 320, width: '100%', backgroundColor: '#0F172A' },
  customerPin: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff',
    borderWidth: 3,
    borderColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  carPin: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#EA580C',
    borderWidth: 2,
    borderColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  cta: {
    marginTop: 12,
    backgroundColor: '#F97316',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  ctaText: { color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 14 },
});
