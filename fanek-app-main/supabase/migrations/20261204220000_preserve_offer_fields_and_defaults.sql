-- Compatibility migration; review and apply only on staging after approval.
-- Existing rows and registered commission values are preserved.
ALTER TABLE public.profiles ALTER COLUMN commission_rate SET DEFAULT 15;
ALTER TABLE public.offers ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE public.offers ADD COLUMN IF NOT EXISTS customer_description text;
ALTER TABLE public.offers ADD COLUMN IF NOT EXISTS technician_description text;
ALTER TABLE public.offers ADD COLUMN IF NOT EXISTS service_categories jsonb NOT NULL DEFAULT '[]'::jsonb;
UPDATE public.offers SET customer_description = COALESCE(customer_description, description), technician_description = COALESCE(technician_description, description) WHERE customer_description IS NULL OR technician_description IS NULL;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS read_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread ON public.notifications(recipient_id, read_at, created_at DESC);
DROP POLICY IF EXISTS "notifications_update_recipient_read" ON public.notifications;
CREATE POLICY "notifications_update_recipient_read" ON public.notifications FOR UPDATE TO authenticated USING (recipient_id = auth.uid()) WITH CHECK (recipient_id = auth.uid());

-- Idempotency for admin wallet adjustments. Apply on staging first.
CREATE TABLE IF NOT EXISTS public.admin_wallet_adjustment_requests (
  request_id uuid PRIMARY KEY,
  technician_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  admin_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  amount numeric NOT NULL,
  reason text NOT NULL,
  result_balance numeric,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.admin_wallet_adjustment_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_wallet_adjustment_requests FROM PUBLIC, authenticated;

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
  IF p_request_id IS NULL OR p_amount IS NULL OR p_amount::text IN ('NaN', 'Infinity', '-Infinity') OR p_amount = 0 OR length(trim(coalesce(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'invalid wallet adjustment';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = p_technician_id AND role = 'technician') THEN
    RAISE EXCEPTION 'technician not found';
  END IF;

  INSERT INTO admin_wallet_adjustment_requests (request_id, technician_id, admin_id, amount, reason)
  VALUES (p_request_id, p_technician_id, auth.uid(), p_amount, trim(p_reason))
  ON CONFLICT (request_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN
    SELECT * INTO v_existing FROM admin_wallet_adjustment_requests WHERE request_id = p_request_id;
    IF v_existing.technician_id <> p_technician_id OR v_existing.amount <> p_amount OR v_existing.reason <> trim(p_reason) THEN
      RAISE EXCEPTION 'request_id already used with different adjustment';
    END IF;
    RETURN jsonb_build_object('success', true, 'idempotent', true, 'balance', v_existing.result_balance);
  END IF;

  SELECT * INTO v_wallet FROM wallets WHERE technician_id = p_technician_id FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO wallets (technician_id) VALUES (p_technician_id) RETURNING * INTO v_wallet;
  END IF;
  v_before := v_wallet.balance;
  v_after := v_before + p_amount;
  IF v_after < 0 THEN RAISE EXCEPTION 'wallet balance cannot be negative'; END IF;
  UPDATE wallets SET balance = v_after, updated_at = now() WHERE id = v_wallet.id;
  INSERT INTO financial_ledger (wallet_id, technician_id, type, amount, balance_before, balance_after, description)
  VALUES (v_wallet.id, p_technician_id, CASE WHEN p_amount > 0 THEN 'admin_credit' ELSE 'admin_debit' END,
    p_amount, v_before, v_after, trim(p_reason));
  UPDATE admin_wallet_adjustment_requests SET result_balance = v_after WHERE request_id = p_request_id;
  RETURN jsonb_build_object('success', true, 'idempotent', false, 'balance', v_after);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_adjust_wallet(uuid, numeric, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_adjust_wallet(uuid, numeric, text, uuid) TO authenticated;
