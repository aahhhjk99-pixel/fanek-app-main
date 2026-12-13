-- Ensure technician availability can be toggled even on older schemas.
-- Safe to run multiple times.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS technician_enabled boolean NOT NULL DEFAULT false;

-- Backfill from existing status
UPDATE public.profiles
SET technician_enabled = true
WHERE role = 'technician'
  AND technician_status IN ('available', 'busy')
  AND technician_enabled = false;

CREATE OR REPLACE FUNCTION public.set_technician_availability(p_enabled boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile profiles%ROWTYPE;
  v_active int;
  v_min_balance numeric;
  v_balance numeric;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'غير مصرح');
  END IF;

  SELECT * INTO v_profile FROM profiles WHERE id = v_uid AND role = 'technician' FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'حساب الفني غير موجود');
  END IF;
  IF v_profile.account_status IS DISTINCT FROM 'active' OR v_profile.verification_status IS DISTINCT FROM 'approved' THEN
    RETURN jsonb_build_object('success', false, 'message', 'يجب اعتماد الحساب وتفعيله أولاً');
  END IF;

  SELECT count(*) INTO v_active
  FROM orders
  WHERE technician_id = v_uid
    AND status NOT IN ('completed', 'cancelled');

  IF NOT p_enabled AND v_active > 0 THEN
    RETURN jsonb_build_object('success', false, 'message', 'لا يمكن إيقاف التفعيل أثناء وجود طلب نشط');
  END IF;

  IF p_enabled THEN
    SELECT COALESCE((value::text)::numeric, 5) INTO v_min_balance
    FROM app_settings WHERE key = 'min_wallet_to_accept';
    SELECT COALESCE(balance, 0) INTO v_balance FROM wallets WHERE technician_id = v_uid;
    IF COALESCE(v_balance, 0) < COALESCE(v_min_balance, 5) THEN
      RETURN jsonb_build_object('success', false, 'message', 'الرصيد غير كافٍ للتفعيل');
    END IF;
  END IF;

  UPDATE profiles
  SET technician_enabled = p_enabled,
      technician_status = CASE WHEN p_enabled THEN 'available' ELSE 'offline' END
  WHERE id = v_uid;

  RETURN jsonb_build_object('success', true, 'enabled', p_enabled,
    'technician_status', CASE WHEN p_enabled THEN 'available' ELSE 'offline' END);
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_technician_availability(boolean) TO authenticated;
