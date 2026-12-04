-- Final security hardening for the FANEK client fixes.
-- Safe to apply after 20261204220000_preserve_offer_fields_and_defaults.sql.

-- Only a customer with an authenticated session can use the nearest-technician
-- search. The function returns an ID and distance only, never coordinates.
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
    FROM public.profiles p
    JOIN public.services s ON s.id = p_service_id
    JOIN public.wallets w ON w.technician_id = p.id
    WHERE auth.uid() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.profiles requester
        WHERE requester.id = auth.uid() AND requester.role = 'customer'
      )
      AND p_customer_lat BETWEEN -90 AND 90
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

-- Ensure a reused request_id can only return the result for the exact same
-- admin, technician, amount, and reason.
CREATE OR REPLACE FUNCTION public.admin_adjust_wallet(
  p_technician_id uuid,
  p_amount numeric,
  p_reason text,
  p_request_id uuid
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_wallet wallets%ROWTYPE;
  v_before numeric;
  v_after numeric;
  v_inserted integer;
  v_existing admin_wallet_adjustment_requests%ROWTYPE;
BEGIN
  IF NOT public.current_user_is_admin() THEN RAISE EXCEPTION 'admin authorization required'; END IF;
  IF p_request_id IS NULL OR p_amount IS NULL
     OR p_amount::text IN ('NaN', 'Infinity', '-Infinity')
     OR p_amount = 0 OR length(trim(coalesce(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'invalid wallet adjustment';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_technician_id AND role = 'technician') THEN
    RAISE EXCEPTION 'technician not found';
  END IF;

  INSERT INTO public.admin_wallet_adjustment_requests
    (request_id, technician_id, admin_id, amount, reason)
  VALUES (p_request_id, p_technician_id, auth.uid(), p_amount, trim(p_reason))
  ON CONFLICT (request_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    SELECT * INTO v_existing FROM public.admin_wallet_adjustment_requests WHERE request_id = p_request_id;
    IF v_existing.admin_id <> auth.uid()
       OR v_existing.technician_id <> p_technician_id
       OR v_existing.amount <> p_amount
       OR v_existing.reason <> trim(p_reason) THEN
      RAISE EXCEPTION 'request_id already used with different adjustment';
    END IF;
    RETURN jsonb_build_object('success', true, 'idempotent', true, 'balance', v_existing.result_balance);
  END IF;

  SELECT * INTO v_wallet FROM public.wallets WHERE technician_id = p_technician_id FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.wallets (technician_id) VALUES (p_technician_id) RETURNING * INTO v_wallet;
  END IF;
  v_before := v_wallet.balance;
  v_after := v_before + p_amount;
  IF v_after < 0 THEN RAISE EXCEPTION 'wallet balance cannot be negative'; END IF;

  UPDATE public.wallets SET balance = v_after, updated_at = now() WHERE id = v_wallet.id;
  INSERT INTO public.financial_ledger
    (wallet_id, technician_id, type, amount, balance_before, balance_after, description)
  VALUES (v_wallet.id, p_technician_id,
    CASE WHEN p_amount > 0 THEN 'admin_credit' ELSE 'admin_debit' END,
    p_amount, v_before, v_after, trim(p_reason));
  UPDATE public.admin_wallet_adjustment_requests SET result_balance = v_after WHERE request_id = p_request_id;
  RETURN jsonb_build_object('success', true, 'idempotent', false, 'balance', v_after);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_adjust_wallet(uuid, numeric, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_adjust_wallet(uuid, numeric, text, uuid) TO authenticated;

-- RLS policy limits the target row; this trigger limits the changed columns to
-- read_at, so a recipient cannot alter notification content or recipient_id.
CREATE OR REPLACE FUNCTION public.enforce_notification_read_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'read_at') IS DISTINCT FROM (to_jsonb(OLD) - 'read_at') THEN
    RAISE EXCEPTION 'only read_at may be updated on notifications';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS notifications_read_only_update ON public.notifications;
CREATE TRIGGER notifications_read_only_update
BEFORE UPDATE ON public.notifications
FOR EACH ROW EXECUTE FUNCTION public.enforce_notification_read_only();
