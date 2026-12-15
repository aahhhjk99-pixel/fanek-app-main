export type Coord = { lat: number; lng: number };

/**
 * يصحّح الإحداثيات إذا كانت مقلوبة (شائع في ليبيا عندما lat≈13 و lng≈32).
 * ليبيا تقريباً: lat 24–33 ، lng 9–25.
 */
export function normalizeCoord(lat: number, lng: number): Coord | null {
  const a = Number(lat);
  const b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;

  const inLibya = (x: number, y: number) => x >= 23 && x <= 34 && y >= 8 && y <= 26;
  if (inLibya(a, b)) return { lat: a, lng: b };
  if (inLibya(b, a)) return { lat: b, lng: a };

  // إن لم تكن في نطاق ليبيا، أبقِ الترتيب المنطقي: |lat| <= 90 و |lng| <= 180
  if (Math.abs(a) <= 90 && Math.abs(b) <= 180) {
    // إذا lat أصغر بكثير ويشبه خط طول شمال أفريقيا، بدّل
    if (Math.abs(a) < 20 && Math.abs(b) > 20 && Math.abs(b) <= 90) {
      return { lat: b, lng: a };
    }
    return { lat: a, lng: b };
  }
  if (Math.abs(b) <= 90 && Math.abs(a) <= 180) return { lat: b, lng: a };
  return null;
}

export function coordsEqual(a: Coord | null, b: Coord | null, eps = 0.00015): boolean {
  if (!a || !b) return false;
  return Math.abs(a.lat - b.lat) <= eps && Math.abs(a.lng - b.lng) <= eps;
}

export function distanceMeters(a: Coord, b: Coord): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const la1 = toRad(a.lat);
  const la2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
