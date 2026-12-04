-- Adds the RPC used by create-request.tsx. Apply only after staging review.
CREATE OR REPLACE FUNCTION public.find_nearest_technician(
  p_service_id uuid,
  p_customer_lat numeric,
  p_customer_lng numeric,
  p_max_distance_km numeric DEFAULT 35
)
RETURNS TABLE (technician_id uuid, distance_km numeric)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH candidates AS (
    SELECT
      p.id AS technician_id,
      round((6371 * acos(least(1, greatest(-1,
        cos(radians(p_customer_lat)) * cos(radians(p.location_lat)) *
        cos(radians(p.location_lng) - radians(p_customer_lng)) +
        sin(radians(p_customer_lat)) * sin(radians(p.location_lat))
      ))))::numeric, 3) AS distance_km
    FROM profiles p
    JOIN services s ON s.id = p_service_id
    JOIN wallets w ON w.technician_id = p.id
    WHERE p_customer_lat BETWEEN -90 AND 90
      AND p_customer_lng BETWEEN -180 AND 180
      AND p_max_distance_km > 0
      AND p_max_distance_km <= 500
      AND p.role = 'technician'
      AND p.account_status = 'active'
      AND p.verification_status = 'approved'
      AND p.technician_status = 'available'
      AND w.balance > 0
      AND p.location_lat BETWEEN -90 AND 90
      AND p.location_lng BETWEEN -180 AND 180
      AND (p.specialty = s.category OR p.specialty = s.name)
  )
  SELECT c.technician_id, c.distance_km
  FROM candidates c
  WHERE c.distance_km <= p_max_distance_km
  ORDER BY c.distance_km ASC
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.find_nearest_technician(uuid, numeric, numeric, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.find_nearest_technician(uuid, numeric, numeric, numeric) TO authenticated;
