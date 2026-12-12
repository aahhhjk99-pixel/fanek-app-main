-- FANEK: durable technician availability and server-side order dispatch.
-- The server is the source of truth; the mobile app is only a client of these RPCs.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS technician_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.push_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token text NOT NULL,
  platform text NOT NULL DEFAULT 'unknown',
  enabled boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, token)
);
ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS push_tokens_self ON public.push_tokens;
CREATE POLICY push_tokens_self ON public.push_tokens FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE INDEX IF NOT EXISTS idx_push_tokens_user_enabled ON public.push_tokens(user_id) WHERE enabled = true;

-- Preserve currently active technicians when this migration is first deployed.
UPDATE public.profiles
SET technician_enabled = true
WHERE role = 'technician' AND technician_status IN ('available', 'busy');

CREATE INDEX IF NOT EXISTS idx_profiles_dispatch_eligible
  ON public.profiles (technician_status, technician_enabled, verification_status, account_status)
  WHERE role = 'technician';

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

-- A new order starts unassigned. The trigger below fans it out to every eligible
-- technician; no client must keep polling or remain open for dispatch to happen.
CREATE OR REPLACE FUNCTION public.create_order(
  p_service_id uuid,
  p_customer_lat double precision,
  p_customer_lng double precision,
  p_address text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_max_distance_km double precision DEFAULT 35
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_id uuid := auth.uid();
  v_order_id uuid;
  v_active int;
BEGIN
  IF v_customer_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'غير مصرح');
  END IF;
  SELECT count(*) INTO v_active FROM orders
    WHERE customer_id = v_customer_id AND status NOT IN ('completed', 'cancelled');
  IF v_active > 0 THEN
    RETURN jsonb_build_object('success', false, 'message', 'لديك طلب نشط بالفعل');
  END IF;

  INSERT INTO orders (
    customer_id, technician_id, service_id, status, location_lat, location_lng,
    location_address, description
  ) VALUES (
    v_customer_id, NULL, p_service_id, 'new', p_customer_lat, p_customer_lng,
    COALESCE(p_address, 'طرابلس، ليبيا'), COALESCE(p_description, '')
  ) RETURNING id INTO v_order_id;

  RETURN jsonb_build_object('success', true, 'order_id', v_order_id,
    'message', 'تم إرسال الطلب للفنيين المؤهلين');
END;
$$;
GRANT EXECUTE ON FUNCTION public.create_order(uuid, double precision, double precision, text, text, double precision) TO authenticated;

CREATE OR REPLACE FUNCTION public.dispatch_new_order_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_min_balance numeric;
BEGIN
  IF NEW.status <> 'new' OR NEW.technician_id IS NOT NULL THEN
    RETURN NEW;
  END IF;
  SELECT COALESCE((value::text)::numeric, 5) INTO v_min_balance
    FROM app_settings WHERE key = 'min_wallet_to_accept';

  INSERT INTO public.notifications (title, body, target_type, recipient_id, created_by, data)
  SELECT 'طلب خدمة جديد', 'لديك طلب خدمة جديد بالقرب منك. افتح التطبيق لمراجعته.',
         'technicians', p.id, NULL,
         jsonb_build_object('type', 'new_order', 'orderId', NEW.id)
  FROM profiles p
  JOIN wallets w ON w.technician_id = p.id
  WHERE p.role = 'technician'
    AND p.technician_enabled = true
    AND p.technician_status = 'available'
    AND p.verification_status = 'approved'
    AND p.account_status = 'active'
    AND w.balance >= COALESCE(v_min_balance, 5)
    AND NOT EXISTS (
      SELECT 1 FROM orders active_order
      WHERE active_order.technician_id = p.id
        AND active_order.status NOT IN ('completed', 'cancelled')
    )
    AND p.location_lat IS NOT NULL AND p.location_lng IS NOT NULL
    AND 6371 * acos(least(1.0, greatest(-1.0,
      cos(radians(NEW.location_lat)) * cos(radians(p.location_lat)) *
      cos(radians(p.location_lng) - radians(NEW.location_lng)) +
      sin(radians(NEW.location_lat)) * sin(radians(p.location_lat))
    ))) <= 35
    AND NOT EXISTS (
      SELECT 1 FROM notifications n
      WHERE n.recipient_id = p.id AND n.data->>'orderId' = NEW.id::text
    );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_create_technician_notification ON public.orders;
DROP TRIGGER IF EXISTS orders_dispatch_technician_notifications ON public.orders;
CREATE TRIGGER orders_dispatch_technician_notifications
AFTER INSERT ON public.orders FOR EACH ROW
EXECUTE FUNCTION public.dispatch_new_order_notifications();

-- Acceptance locks both rows and checks all eligibility conditions in one transaction.
CREATE OR REPLACE FUNCTION public.accept_order(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order orders%ROWTYPE;
  v_profile profiles%ROWTYPE;
  v_active int;
  v_min_balance numeric;
  v_balance numeric;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'message', 'غير مصرح'); END IF;
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status IS DISTINCT FROM 'new' OR v_order.technician_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'الطلب لم يعد متاحاً');
  END IF;
  SELECT * INTO v_profile FROM profiles WHERE id = v_uid AND role = 'technician' FOR UPDATE;
  IF NOT FOUND OR v_profile.technician_enabled IS DISTINCT FROM true
     OR v_profile.technician_status IS DISTINCT FROM 'available'
     OR v_profile.verification_status IS DISTINCT FROM 'approved'
     OR v_profile.account_status IS DISTINCT FROM 'active' THEN
    RETURN jsonb_build_object('success', false, 'message', 'الفني غير مؤهل حالياً');
  END IF;
  SELECT count(*) INTO v_active FROM orders
    WHERE technician_id = v_uid AND status NOT IN ('completed', 'cancelled');
  IF v_active > 0 THEN RETURN jsonb_build_object('success', false, 'message', 'لديك طلب نشط بالفعل'); END IF;
  SELECT COALESCE((value::text)::numeric, 5) INTO v_min_balance FROM app_settings WHERE key = 'min_wallet_to_accept';
  SELECT COALESCE(balance, 0) INTO v_balance FROM wallets WHERE technician_id = v_uid;
  IF COALESCE(v_balance, 0) < COALESCE(v_min_balance, 5) THEN
    RETURN jsonb_build_object('success', false, 'message', 'الرصيد غير كافٍ');
  END IF;

  UPDATE orders SET technician_id = v_uid, status = 'accepted', accepted_at = now()
    WHERE id = p_order_id AND status = 'new' AND technician_id IS NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'message', 'تعذر القبول'); END IF;
  UPDATE profiles SET technician_status = 'busy' WHERE id = v_uid;
  UPDATE notifications SET data = data || jsonb_build_object('claimed', true)
    WHERE recipient_id <> v_uid AND data->>'orderId' = p_order_id::text AND data->>'claimed' IS DISTINCT FROM 'true';
  RETURN jsonb_build_object('success', true, 'order_id', p_order_id);
END;
$$;
GRANT EXECUTE ON FUNCTION public.accept_order(uuid) TO authenticated;

-- Completion/cancellation must never turn an explicitly offline technician on.
CREATE OR REPLACE FUNCTION public.keep_technician_activation_intent()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status IN ('completed', 'cancelled') AND NEW.technician_id IS NOT NULL THEN
    UPDATE profiles SET technician_status = CASE WHEN technician_enabled THEN 'available' ELSE 'offline' END
      WHERE id = NEW.technician_id AND technician_status = 'available';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS orders_restore_technician_status ON public.orders;
CREATE TRIGGER orders_restore_technician_status
AFTER UPDATE OF status ON public.orders FOR EACH ROW
WHEN (NEW.status IN ('completed', 'cancelled'))
EXECUTE FUNCTION public.keep_technician_activation_intent();
