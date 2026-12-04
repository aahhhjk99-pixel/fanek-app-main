-- FANEK / Supabase database compatibility patch
-- Generated for manual execution in Supabase SQL Editor.
--
-- Safety guarantees:
--   * Does NOT update existing commission_rate values.
--   * Does NOT update wallet balances.
--   * Does NOT delete users, orders, invoices, or financial records.
--   * The only data backfill copies the existing offers.description into newly
--     added nullable audience-specific description columns when they are NULL.
--
-- Recommended: take a Supabase backup first, execute this file once, then run
-- the verification queries at the bottom. This file assumes the original FANEK
-- schema and earlier migrations already exist.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1) New technician commission default
-- ---------------------------------------------------------------------------
-- This affects new profile rows only. Existing commission_rate values remain
-- unchanged because there is intentionally no UPDATE on profiles here.
ALTER TABLE public.profiles
  ALTER COLUMN commission_rate SET DEFAULT 15;

-- ---------------------------------------------------------------------------
-- 2) Offer media, audience-specific copy, and service categories
-- ---------------------------------------------------------------------------
ALTER TABLE public.offers
  ADD COLUMN IF NOT EXISTS image_url text;

ALTER TABLE public.offers
  ADD COLUMN IF NOT EXISTS customer_description text;

ALTER TABLE public.offers
  ADD COLUMN IF NOT EXISTS technician_description text;

ALTER TABLE public.offers
  ADD COLUMN IF NOT EXISTS service_categories jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Safe, non-destructive backfill. It never overwrites an existing custom copy.
UPDATE public.offers
SET
  customer_description = COALESCE(customer_description, description),
  technician_description = COALESCE(technician_description, description)
WHERE customer_description IS NULL
   OR technician_description IS NULL;

-- ---------------------------------------------------------------------------
-- 3) Notification recipient/read state
-- ---------------------------------------------------------------------------
-- recipient_id is included defensively in case the earlier notification
-- migration was not applied in this database.
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS recipient_id uuid
    REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS read_at timestamptz;

-- Some notification producers may not have a creator (for example, a system
-- event), so preserve compatibility with the existing application.
ALTER TABLE public.notifications
  ALTER COLUMN created_by DROP NOT NULL;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notifications_select_admin" ON public.notifications;
CREATE POLICY "notifications_select_admin"
ON public.notifications
FOR SELECT TO authenticated
USING (
  public.current_user_is_admin()
  OR recipient_id = auth.uid()
);

DROP POLICY IF EXISTS "notifications_update_recipient_read" ON public.notifications;
CREATE POLICY "notifications_update_recipient_read"
ON public.notifications
FOR UPDATE TO authenticated
USING (recipient_id = auth.uid())
WITH CHECK (recipient_id = auth.uid());

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
  ON public.notifications (recipient_id, read_at, created_at DESC);

-- ---------------------------------------------------------------------------
-- 4) Nearest eligible technician RPC
-- ---------------------------------------------------------------------------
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

REVOKE ALL ON FUNCTION public.find_nearest_technician(uuid, numeric, numeric, numeric)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.find_nearest_technician(uuid, numeric, numeric, numeric)
  TO authenticated;

-- ---------------------------------------------------------------------------
-- 5) Idempotent admin wallet adjustments
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_wallet_adjustment_requests (
  request_id uuid PRIMARY KEY,
  technician_id uuid NOT NULL
    REFERENCES public.profiles(id) ON DELETE RESTRICT,
  admin_id uuid NOT NULL
    REFERENCES public.profiles(id) ON DELETE RESTRICT,
  amount numeric NOT NULL,
  reason text NOT NULL,
  result_balance numeric,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_wallet_adjustment_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_wallet_adjustment_requests FROM PUBLIC, authenticated;

CREATE OR REPLACE FUNCTION public.admin_adjust_wallet(
  p_technician_id uuid,
  p_amount numeric,
  p_reason text,
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet wallets%ROWTYPE;
  v_before numeric;
  v_after numeric;
  v_inserted integer;
  v_existing admin_wallet_adjustment_requests%ROWTYPE;
BEGIN
  IF NOT public.current_user_is_admin() THEN
    RAISE EXCEPTION 'admin authorization required';
  END IF;

  IF p_request_id IS NULL
     OR p_amount IS NULL
     OR p_amount::text IN ('NaN', 'Infinity', '-Infinity')
     OR p_amount = 0
     OR length(trim(coalesce(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'invalid wallet adjustment';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_technician_id
      AND role = 'technician'
  ) THEN
    RAISE EXCEPTION 'technician not found';
  END IF;

  -- The unique request_id makes concurrent duplicate submissions converge on
  -- one financial operation.
  INSERT INTO public.admin_wallet_adjustment_requests
    (request_id, technician_id, admin_id, amount, reason)
  VALUES
    (p_request_id, p_technician_id, auth.uid(), p_amount, trim(p_reason))
  ON CONFLICT (request_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    SELECT *
    INTO v_existing
    FROM public.admin_wallet_adjustment_requests
    WHERE request_id = p_request_id;

    IF v_existing.technician_id <> p_technician_id
       OR v_existing.amount <> p_amount
       OR v_existing.reason <> trim(p_reason) THEN
      RAISE EXCEPTION 'request_id already used with different adjustment';
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'idempotent', true,
      'balance', v_existing.result_balance
    );
  END IF;

  SELECT *
  INTO v_wallet
  FROM public.wallets
  WHERE technician_id = p_technician_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.wallets (technician_id)
    VALUES (p_technician_id)
    RETURNING * INTO v_wallet;
  END IF;

  v_before := v_wallet.balance;
  v_after := v_before + p_amount;

  IF v_after < 0 THEN
    RAISE EXCEPTION 'wallet balance cannot be negative';
  END IF;

  UPDATE public.wallets
  SET balance = v_after, updated_at = now()
  WHERE id = v_wallet.id;

  INSERT INTO public.financial_ledger
    (wallet_id, technician_id, type, amount,
     balance_before, balance_after, description)
  VALUES
    (v_wallet.id, p_technician_id,
     CASE WHEN p_amount > 0 THEN 'admin_credit' ELSE 'admin_debit' END,
     p_amount, v_before, v_after, trim(p_reason));

  UPDATE public.admin_wallet_adjustment_requests
  SET result_balance = v_after
  WHERE request_id = p_request_id;

  RETURN jsonb_build_object(
    'success', true,
    'idempotent', false,
    'balance', v_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_adjust_wallet(uuid, numeric, text, uuid)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_adjust_wallet(uuid, numeric, text, uuid)
  TO authenticated;

-- ---------------------------------------------------------------------------
-- 6) Stronger admin profile update validation
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_profile(
  p_profile_id uuid,
  p_role text DEFAULT NULL,
  p_commission_rate numeric DEFAULT NULL,
  p_verification_status text DEFAULT NULL,
  p_account_status text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated integer;
BEGIN
  IF NOT public.current_user_is_admin() THEN
    RAISE EXCEPTION 'admin authorization required';
  END IF;

  IF p_role IS NOT NULL
     AND p_role NOT IN ('customer', 'technician', 'admin') THEN
    RAISE EXCEPTION 'invalid role';
  END IF;

  IF p_commission_rate IS NOT NULL
     AND (p_commission_rate::text IN ('NaN', 'Infinity', '-Infinity')
          OR p_commission_rate < 0
          OR p_commission_rate > 100) THEN
    RAISE EXCEPTION 'invalid commission rate';
  END IF;

  IF p_verification_status IS NOT NULL
     AND p_verification_status NOT IN ('pending', 'approved', 'rejected') THEN
    RAISE EXCEPTION 'invalid verification status';
  END IF;

  IF p_account_status IS NOT NULL
     AND p_account_status NOT IN ('active', 'banned') THEN
    RAISE EXCEPTION 'invalid account status';
  END IF;

  UPDATE public.profiles
  SET role = COALESCE(p_role, role),
      commission_rate = COALESCE(p_commission_rate, commission_rate),
      verification_status = COALESCE(p_verification_status, verification_status),
      account_status = COALESCE(p_account_status, account_status)
  WHERE id = p_profile_id;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RAISE EXCEPTION 'profile not found';
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_profile(uuid, text, numeric, text, text)
  TO authenticated;

COMMIT;

-- ---------------------------------------------------------------------------
-- Optional verification queries (run separately after COMMIT if desired)
-- ---------------------------------------------------------------------------
-- SELECT column_name FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'offers'
-- ORDER BY ordinal_position;
--
-- SELECT column_name FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'notifications'
-- ORDER BY ordinal_position;
--
-- SELECT routine_name, routine_schema
-- FROM information_schema.routines
-- WHERE routine_schema = 'public'
--   AND routine_name IN (
--     'find_nearest_technician',
--     'admin_adjust_wallet',
--     'admin_update_profile'
--   );
--
-- SELECT column_default
-- FROM information_schema.columns
-- WHERE table_schema = 'public'
--   AND table_name = 'profiles'
--   AND column_name = 'commission_rate';

-- ---------------------------------------------------------------------------
-- 7) Final security hardening
-- ---------------------------------------------------------------------------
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
