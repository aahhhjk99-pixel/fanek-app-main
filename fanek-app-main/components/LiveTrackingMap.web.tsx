import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

interface LiveTrackingMapProps {
  technicianLocation: { lat: number; lng: number } | null;
  customerLocation: { lat: number; lng: number } | null;
  technicianName?: string;
  orderStatus?: string;
}

export default function LiveTrackingMap({ technicianLocation, customerLocation, technicianName, orderStatus }: LiveTrackingMapProps) {
  const target = technicianLocation || customerLocation;
  const mapUrl = target ? `https://www.openstreetmap.org/?mlat=${target.lat}&mlon=${target.lng}#map=16/${target.lat}/${target.lng}` : null;
  return (
    <View style={styles.container}>
      <Text style={styles.title}>التتبع المباشر</Text>
      <Text style={styles.status}>{orderStatus === 'en_route' ? `الفني ${technicianName || ''} في الطريق إليك` : 'بانتظار تحديث موقع الفني'}</Text>
      {technicianLocation && <Text style={styles.coordinate}>موقع الفني: {technicianLocation.lat.toFixed(5)}, {technicianLocation.lng.toFixed(5)}</Text>}
      {customerLocation && <Text style={styles.coordinate}>موقع الخدمة: {customerLocation.lat.toFixed(5)}, {customerLocation.lng.toFixed(5)}</Text>}
      {mapUrl && <Pressable accessibilityRole="link" onPress={() => Linking.openURL(mapUrl)} style={styles.button}><Text style={styles.buttonText}>فتح الموقع على الخريطة</Text></Pressable>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', minHeight: 180, borderRadius: 16, padding: 20, marginVertical: 12, backgroundColor: '#131B2E', borderWidth: 1, borderColor: '#2563EB', justifyContent: 'center', alignItems: 'center', gap: 8 },
  title: { color: '#F8FAFC', fontFamily: 'Cairo-Bold', fontSize: 16 },
  status: { color: '#38BDF8', fontFamily: 'Cairo-Medium', fontSize: 13, textAlign: 'center' },
  coordinate: { color: '#94A3B8', fontFamily: 'Cairo-Regular', fontSize: 12, textAlign: 'center' },
  button: { marginTop: 8, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: '#2563EB' },
  buttonText: { color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 13 },
});
