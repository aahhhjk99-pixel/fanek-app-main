-- Dispatch eligible technicians by technician_status when technician_enabled is missing/false legacy rows.
-- Safe/idempotent.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS technician_enabled boolean NOT NULL DEFAULT false;

UPDATE public.profiles
SET technician_enabled = true
WHERE role = 'technician'
  AND technician_status IN ('available', 'busy');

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
  SELECT
    'طلب خدمة جديد',
    'لديك طلب خدمة جديد بالقرب منك. افتح التطبيق لمراجعته والموافقة.',
    'technicians',
    p.id,
    NULL,
    jsonb_build_object('type', 'new_order', 'orderId', NEW.id)
  FROM profiles p
  LEFT JOIN wallets w ON w.technician_id = p.id
  WHERE p.role = 'technician'
    AND p.technician_status = 'available'
    AND (p.technician_enabled IS DISTINCT FROM false OR p.technician_status = 'available')
    AND p.verification_status = 'approved'
    AND p.account_status = 'active'
    AND COALESCE(w.balance, 0) >= COALESCE(v_min_balance, 5);

  RETURN NEW;
END;
$$;
