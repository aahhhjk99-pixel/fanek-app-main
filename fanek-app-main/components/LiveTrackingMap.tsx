import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Text, Platform } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, PROVIDER_DEFAULT } from 'react-native-maps';
import { Car, Home } from 'lucide-react-native';

interface LiveTrackingMapProps {
  technicianLocation: { lat: number; lng: number } | null;
  customerLocation: { lat: number; lng: number } | null;
  technicianName?: string;
  orderStatus?: string;
}

export default function LiveTrackingMap({
  technicianLocation,
  customerLocation,
  technicianName,
  orderStatus,
}: LiveTrackingMapProps) {
  const mapRef = useRef<MapView | null>(null);

  useEffect(() => {
    if (!technicianLocation || !mapRef.current) return;
    mapRef.current.animateToRegion(
      {
        latitude: technicianLocation.lat,
        longitude: technicianLocation.lng,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      },
      600,
    );
  }, [technicianLocation?.lat, technicianLocation?.lng]);

  // إحداثيات افتراضية (مثلاً طرابلس، ليبيا) في حال لم يتم تحديد الموقع بعد
  const defaultRegion = {
    latitude: customerLocation?.lat || 32.8872,
    longitude: customerLocation?.lng || 13.1913,
    latitudeDelta: 0.012,
    longitudeDelta: 0.012,
  };

  const hasCustomer =
    customerLocation &&
    Number.isFinite(Number(customerLocation.lat)) &&
    Number.isFinite(Number(customerLocation.lng));
  const hasTech =
    technicianLocation &&
    Number.isFinite(Number(technicianLocation.lat)) &&
    Number.isFinite(Number(technicianLocation.lng));

  if (!hasCustomer && !hasTech) {
    return (
      <View style={[styles.container, { alignItems: 'center', justifyContent: 'center', padding: 16 }]}>
        <Text style={{ color: '#94A3B8', fontFamily: 'Cairo-Regular', textAlign: 'center' }}>
          بانتظار إحداثيات صحيحة للعرض على الخريطة
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : PROVIDER_DEFAULT}
        style={styles.map}
        mapType="standard"
        region={
          customerLocation
            ? {
                latitude: customerLocation.lat,
                longitude: customerLocation.lng,
                latitudeDelta: 0.012,
                longitudeDelta: 0.012,
              }
            : defaultRegion
        }
      >
        {/* علامة منزل الزبون على الخريطة */}
        {customerLocation && (
          <Marker
            coordinate={{
              latitude: customerLocation.lat,
              longitude: customerLocation.lng,
            }}
            title="موقعك (المنزل)"
            description="مكان تواجد طلب الصيانة"
          >
            <View style={styles.markerHouse}>
              <Home size={18} color="#D4AF37" />
            </View>
          </Marker>
        )}

        {/* علامة سيارة الفني المتحركة لحظياً */}
        {technicianLocation && (
          <Marker
            coordinate={{
              latitude: technicianLocation.lat,
              longitude: technicianLocation.lng,
            }}
            title={technicianName ? `الفني: ${technicianName}` : 'فني فنًيك'}
            description="في الطريق إليك"
          >
            <View style={styles.markerCar}>
              <Car size={20} color="#D4AF37" />
            </View>
          </Marker>
        )}
      </MapView>

      {/* شريط حالة التتبع */}
      <View style={styles.statusBanner}>
        <Text style={styles.statusText}>
          {orderStatus === 'en_route' ? '🚗 الفني في الطريق على خريطة Google' : '📍 بانتظار تحرك الفني وتحديث الإحداثيات'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    height: 280,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#D4AF37', // الهوية الذهبية الملكية
    marginVertical: 12,
  },
  map: {
    flex: 1,
  },
  markerHouse: {
    backgroundColor: '#1E3A5F',
    padding: 8,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#D4AF37',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerCar: {
    backgroundColor: '#2563EB',
    padding: 10,
    borderRadius: 22,
    borderWidth: 3,
    borderColor: '#D4AF37',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBanner: {
    position: 'absolute',
    bottom: 10,
    alignSelf: 'center',
    backgroundColor: 'rgba(13, 13, 13, 0.9)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#D4AF37',
  },
  statusText: {
    color: '#D4AF37',
    fontFamily: 'Cairo-Bold',
    fontSize: 11,
  },
});