-- Customer wallet: additive changes only; the technician wallet and commission ledger
-- remain untouched because they have different financial semantics.

-- Agent profiles are created by the existing admin-manage-agent backend function.
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('customer', 'technician', 'admin', 'agent'));

CREATE TABLE IF NOT EXISTS public.customer_wallets (
  customer_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  balance numeric(12,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customer_wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('recharge', 'agent_recharge', 'invoice_payment', 'refund', 'admin_adjustment')),
  amount numeric(12,2) NOT NULL CHECK (amount <> 0),
  balance_before numeric(12,2) NOT NULL CHECK (balance_before >= 0),
  balance_after numeric(12,2) NOT NULL CHECK (balance_after >= 0),
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  recharge_request_id uuid REFERENCES public.recharge_requests(id) ON DELETE SET NULL,
  agent_operation_id uuid REFERENCES public.agent_operations(id) ON DELETE SET NULL,
  idempotency_key text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- A narrowly-scoped reference check allows the client to remove an old Storage
-- object only after its database replacement/deletion has succeeded.
CREATE OR REPLACE FUNCTION public.is_image_url_referenced(p_url text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN auth.uid() IS NULL OR coalesce(trim(p_url), '') = '' THEN true ELSE EXISTS (
    SELECT 1 FROM public.offers WHERE image_url = p_url
    UNION ALL SELECT 1 FROM public.ad_banners WHERE image_url = p_url
    UNION ALL SELECT 1 FROM public.chat_messages WHERE image_url = p_url
    UNION ALL SELECT 1 FROM public.technician_certificates WHERE file_url = p_url
    UNION ALL SELECT 1 FROM public.technician_identity_docs WHERE id_card_url = p_url OR selfie_url = p_url
    UNION ALL SELECT 1 FROM public.disputes WHERE photos::text LIKE '%' || p_url || '%'
    UNION ALL SELECT 1 FROM public.profiles
      WHERE avatar_url = p_url OR id_photo_url = p_url OR id_card_url = p_url OR selfie_url = p_url
         OR work_photos::text LIKE '%' || p_url || '%'
  ) END;
$$;
REVOKE ALL ON FUNCTION public.is_image_url_referenced(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_image_url_referenced(text) TO authenticated;

DROP INDEX IF EXISTS public.customer_wallet_transactions_invoice_once;
CREATE UNIQUE INDEX customer_wallet_transactions_invoice_once
  ON public.customer_wallet_transactions(invoice_id)
  WHERE invoice_id IS NOT NULL AND type = 'invoice_payment';
CREATE INDEX IF NOT EXISTS customer_wallet_transactions_owner_recent
  ON public.customer_wallet_transactions(customer_id, created_at DESC);

ALTER TABLE public.customer_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_wallet_transactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.customer_wallets FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.customer_wallet_transactions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.customer_wallets TO authenticated;
GRANT SELECT ON TABLE public.customer_wallet_transactions TO authenticated;

DROP POLICY IF EXISTS customer_wallet_select_owner_admin ON public.customer_wallets;
CREATE POLICY customer_wallet_select_owner_admin ON public.customer_wallets
  FOR SELECT TO authenticated USING (
    auth.uid() = customer_id OR public.current_user_is_admin()
  );
DROP POLICY IF EXISTS customer_wallet_transactions_select_owner_admin ON public.customer_wallet_transactions;
CREATE POLICY customer_wallet_transactions_select_owner_admin ON public.customer_wallet_transactions
  FOR SELECT TO authenticated USING (
    auth.uid() = customer_id OR public.current_user_is_admin()
  );

-- Reuse the existing recharge-review queue while supporting two mutually exclusive owners.
ALTER TABLE public.recharge_requests
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.recharge_requests ALTER COLUMN technician_id DROP NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recharge_requests_exactly_one_owner'
      AND conrelid = 'public.recharge_requests'::regclass
  ) THEN
    ALTER TABLE public.recharge_requests ADD CONSTRAINT recharge_requests_exactly_one_owner
      CHECK ((technician_id IS NOT NULL) <> (customer_id IS NOT NULL));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS recharge_requests_customer_recent
  ON public.recharge_requests(customer_id, created_at DESC)
  WHERE customer_id IS NOT NULL;

DROP POLICY IF EXISTS select_own_recharges ON public.recharge_requests;
CREATE POLICY select_own_recharges ON public.recharge_requests
  FOR SELECT TO authenticated USING (
    auth.uid() = technician_id OR auth.uid() = customer_id OR public.current_user_is_admin()
  );
DROP POLICY IF EXISTS insert_own_recharges ON public.recharge_requests;
CREATE POLICY insert_own_recharges ON public.recharge_requests
  FOR INSERT TO authenticated WITH CHECK (
    (auth.uid() = technician_id AND EXISTS (
      SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'technician'
    ))
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

-- Agent operations already form the audit trail for technician top-ups. Extend that same
-- table to customer targets and attach a stable request id for safe retries.
ALTER TABLE public.agent_operations
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE public.agent_operations ALTER COLUMN technician_id DROP NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'agent_operations_exactly_one_recipient'
      AND conrelid = 'public.agent_operations'::regclass
  ) THEN
    ALTER TABLE public.agent_operations ADD CONSTRAINT agent_operations_exactly_one_recipient
      CHECK ((technician_id IS NOT NULL) <> (customer_id IS NOT NULL));
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS agent_operations_request_id_once
  ON public.agent_operations(request_id) WHERE request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS agent_operations_customer_recent
  ON public.agent_operations(customer_id, created_at DESC) WHERE customer_id IS NOT NULL;

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'cash';
-- Financial state transitions are available only through the SECURITY DEFINER RPCs.
-- Invoice creation also goes through issue_invoice so client-supplied totals and commission
-- values cannot bypass order ownership/state checks or the technician commission calculation.
DROP POLICY IF EXISTS invoices_insert_technician ON public.invoices;
DROP POLICY IF EXISTS "invoices_insert_technician" ON public.invoices;
REVOKE INSERT ON TABLE public.invoices FROM PUBLIC, anon, authenticated;
REVOKE UPDATE ON TABLE public.invoices FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (status, locked, paid_at) ON TABLE public.invoices FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'invoices_payment_method_allowed'
      AND conrelid = 'public.invoices'::regclass
  ) THEN
    ALTER TABLE public.invoices ADD CONSTRAINT invoices_payment_method_allowed
      CHECK (payment_method IN ('cash', 'wallet'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.ensure_customer_wallet()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_wallet public.customer_wallets%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'customer'
  ) THEN
    RAISE EXCEPTION 'customer authorization required';
  END IF;
  INSERT INTO public.customer_wallets(customer_id) VALUES (auth.uid())
    ON CONFLICT (customer_id) DO NOTHING;
  SELECT * INTO v_wallet FROM public.customer_wallets WHERE customer_id = auth.uid();
  RETURN jsonb_build_object('success', true, 'balance', v_wallet.balance);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_customer_recharge_request(
  p_company text, p_voucher_value numeric, p_voucher_code text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_request_id uuid;
  v_code text := trim(coalesce(p_voucher_code, ''));
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'customer'
  ) THEN RAISE EXCEPTION 'customer authorization required'; END IF;
  IF p_company NOT IN ('libyana', 'al_madar') OR p_voucher_value IS NULL
     OR p_voucher_value <= 0 OR p_voucher_value > 1000 OR length(v_code) < 4 OR length(v_code) > 80 THEN
    RAISE EXCEPTION 'invalid recharge details';
  END IF;

  -- Serialize submissions of the same card code to avoid duplicate review/credit requests.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_company || ':' || lower(v_code), 0));
  IF EXISTS (
    SELECT 1 FROM public.recharge_requests
    WHERE company = p_company AND lower(trim(voucher_code)) = lower(v_code)
      AND status IN ('pending', 'approved')
  ) THEN RAISE EXCEPTION 'voucher code already submitted'; END IF;

  INSERT INTO public.recharge_requests(technician_id, customer_id, company, voucher_value, voucher_code, status)
  VALUES (NULL, auth.uid(), p_company, p_voucher_value, v_code, 'pending')
  RETURNING id INTO v_request_id;
  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_recharge(p_request_id uuid, p_admin_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_request public.recharge_requests%ROWTYPE;
  v_wallet public.wallets%ROWTYPE;
  v_customer_wallet public.customer_wallets%ROWTYPE;
  v_before numeric(12,2);
  v_after numeric(12,2);
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> p_admin_id OR NOT public.current_user_is_admin() THEN
    RAISE EXCEPTION 'admin authorization required';
  END IF;
  SELECT * INTO v_request FROM public.recharge_requests
    WHERE id = p_request_id AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Request not found or already processed'); END IF;

  IF v_request.customer_id IS NOT NULL THEN
    INSERT INTO public.customer_wallets(customer_id) VALUES (v_request.customer_id)
      ON CONFLICT (customer_id) DO NOTHING;
    SELECT * INTO v_customer_wallet FROM public.customer_wallets
      WHERE customer_id = v_request.customer_id FOR UPDATE;
    v_before := v_customer_wallet.balance;
    v_after := v_before + v_request.voucher_value;
    UPDATE public.customer_wallets SET balance = v_after, updated_at = now()
      WHERE customer_id = v_request.customer_id;
    INSERT INTO public.customer_wallet_transactions(
      customer_id, type, amount, balance_before, balance_after,
      recharge_request_id, idempotency_key, description
    ) VALUES (
      v_request.customer_id, 'recharge', v_request.voucher_value, v_before, v_after,
      v_request.id, 'recharge:' || v_request.id::text,
      'شحن عبر كارت ' || CASE WHEN v_request.company = 'libyana' THEN 'ليبيانا' ELSE 'المدار' END
    );
  ELSE
    SELECT * INTO v_wallet FROM public.wallets WHERE technician_id = v_request.technician_id FOR UPDATE;
    IF NOT FOUND THEN
      INSERT INTO public.wallets(technician_id) VALUES (v_request.technician_id) RETURNING * INTO v_wallet;
    END IF;
    v_before := v_wallet.balance;
    v_after := v_before + v_request.voucher_value;
    UPDATE public.wallets SET balance = v_after, updated_at = now() WHERE id = v_wallet.id;
    INSERT INTO public.financial_ledger(wallet_id, technician_id, type, amount, balance_before, balance_after, description)
    VALUES (v_wallet.id, v_request.technician_id, 'recharge', v_request.voucher_value, v_before, v_after, 'اعتماد طلب تعبئة');
  END IF;

  UPDATE public.recharge_requests SET status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
    WHERE id = v_request.id;
  INSERT INTO public.notifications(title, body, target_type, recipient_id, created_by)
  VALUES (
    'تم اعتماد التعبئة',
    'تمت إضافة ' || v_request.voucher_value || ' د.ل إلى محفظتك',
    CASE WHEN v_request.customer_id IS NULL THEN 'technicians' ELSE 'customers' END,
    coalesce(v_request.customer_id, v_request.technician_id), auth.uid()
  );
  RETURN jsonb_build_object('success', true, 'new_balance', v_after);
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_recharge(p_request_id uuid, p_admin_id uuid, p_reason text DEFAULT '')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_request public.recharge_requests%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> p_admin_id OR NOT public.current_user_is_admin() THEN
    RAISE EXCEPTION 'admin authorization required';
  END IF;
  SELECT * INTO v_request FROM public.recharge_requests
    WHERE id = p_request_id AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Request not found or already processed'); END IF;
  UPDATE public.recharge_requests SET status = 'rejected', admin_notes = left(trim(coalesce(p_reason, '')), 1000),
    reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now() WHERE id = v_request.id;
  INSERT INTO public.notifications(title, body, target_type, recipient_id, created_by)
  VALUES (
    'تحديث طلب التعبئة',
    'تم رفض طلب التعبئة' || CASE WHEN trim(coalesce(p_reason, '')) = '' THEN '' ELSE ': ' || trim(p_reason) END,
    CASE WHEN v_request.customer_id IS NULL THEN 'technicians' ELSE 'customers' END,
    coalesce(v_request.customer_id, v_request.technician_id), auth.uid()
  );
  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.find_customers_for_agent(p_query text)
RETURNS TABLE(id uuid, full_name text, phone text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_query text := trim(coalesce(p_query, ''));
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.agents WHERE agents.id = auth.uid() AND agents.status = 'active'
  ) THEN RAISE EXCEPTION 'active agent authorization required'; END IF;
  IF length(v_query) < 2 THEN RETURN; END IF;
  RETURN QUERY
    SELECT p.id, p.full_name, p.phone
    FROM public.profiles p
    WHERE p.role = 'customer'
      AND (p.full_name ILIKE '%' || v_query || '%' OR p.phone ILIKE '%' || v_query || '%')
    ORDER BY p.full_name
    LIMIT 20;
END;
$$;

CREATE OR REPLACE FUNCTION public.agent_topup_customer(
  p_customer_id uuid, p_amount numeric, p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_agent_id uuid := auth.uid();
  v_agent public.agents%ROWTYPE;
  v_agent_wallet public.agent_wallets%ROWTYPE;
  v_customer public.profiles%ROWTYPE;
  v_customer_wallet public.customer_wallets%ROWTYPE;
  v_existing public.agent_operations%ROWTYPE;
  v_daily numeric(12,2);
  v_before numeric(12,2);
  v_after numeric(12,2);
  v_operation_id uuid;
BEGIN
  IF v_agent_id IS NULL OR p_request_id IS NULL THEN RAISE EXCEPTION 'agent and request id required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_request_id::text, 0));
  SELECT * INTO v_existing FROM public.agent_operations WHERE request_id = p_request_id;
  IF FOUND THEN
    IF v_existing.agent_id IS DISTINCT FROM v_agent_id
       OR v_existing.customer_id IS DISTINCT FROM p_customer_id
       OR v_existing.amount IS DISTINCT FROM p_amount THEN
      RAISE EXCEPTION 'idempotency key payload mismatch';
    END IF;
    SELECT * INTO v_customer_wallet FROM public.customer_wallets WHERE customer_id = p_customer_id;
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'operation_id', v_existing.id,
      'new_balance', coalesce(v_customer_wallet.balance, 0));
  END IF;

  SELECT * INTO v_agent FROM public.agents WHERE id = v_agent_id FOR UPDATE;
  IF NOT FOUND OR v_agent.status <> 'active' THEN RAISE EXCEPTION 'agent is not active'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > coalesce(v_agent.operation_limit, 500) THEN
    RAISE EXCEPTION 'invalid amount or operation limit exceeded';
  END IF;
  SELECT * INTO v_customer FROM public.profiles WHERE id = p_customer_id AND role = 'customer';
  IF NOT FOUND THEN RAISE EXCEPTION 'customer not found'; END IF;

  SELECT * INTO v_agent_wallet FROM public.agent_wallets WHERE agent_id = v_agent_id FOR UPDATE;
  IF NOT FOUND OR v_agent_wallet.balance < p_amount THEN RAISE EXCEPTION 'insufficient agent balance'; END IF;
  SELECT coalesce(sum(amount), 0) INTO v_daily FROM public.agent_operations
    WHERE agent_id = v_agent_id AND status = 'completed' AND created_at::date = current_date;
  IF v_daily + p_amount > coalesce(v_agent.daily_limit, 5000) THEN RAISE EXCEPTION 'daily agent limit exceeded'; END IF;

  INSERT INTO public.customer_wallets(customer_id) VALUES (p_customer_id)
    ON CONFLICT (customer_id) DO NOTHING;
  SELECT * INTO v_customer_wallet FROM public.customer_wallets WHERE customer_id = p_customer_id FOR UPDATE;
  v_before := v_customer_wallet.balance;
  v_after := v_before + p_amount;
  UPDATE public.agent_wallets SET balance = balance - p_amount, updated_at = now() WHERE agent_id = v_agent_id;
  UPDATE public.customer_wallets SET balance = v_after, updated_at = now() WHERE customer_id = p_customer_id;
  INSERT INTO public.agent_operations(agent_id, technician_id, customer_id, amount, status, note, processed_at, request_id)
    VALUES (v_agent_id, NULL, p_customer_id, p_amount, 'completed', 'شحن محفظة زبون', now(), p_request_id)
    RETURNING id INTO v_operation_id;
  INSERT INTO public.customer_wallet_transactions(
    customer_id, type, amount, balance_before, balance_after, agent_operation_id,
    idempotency_key, description
  ) VALUES (
    p_customer_id, 'agent_recharge', p_amount, v_before, v_after, v_operation_id,
    'agent:' || p_request_id::text, 'شحن من وكيل فنّيك'
  );
  RETURN jsonb_build_object('success', true, 'operation_id', v_operation_id, 'new_balance', v_after,
    'agent_balance', v_agent_wallet.balance - p_amount);
END;
$$;

CREATE OR REPLACE FUNCTION public.pay_invoice_from_customer_wallet(p_invoice_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_invoice public.invoices%ROWTYPE;
  v_wallet public.customer_wallets%ROWTYPE;
  v_before numeric(12,2);
  v_after numeric(12,2);
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication required'; END IF;
  SELECT * INTO v_invoice FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND OR v_invoice.customer_id <> auth.uid() THEN RAISE EXCEPTION 'customer authorization required'; END IF;
  IF v_invoice.status = 'paid' THEN
    IF v_invoice.payment_method = 'wallet' THEN
      SELECT * INTO v_wallet FROM public.customer_wallets WHERE customer_id = auth.uid();
      RETURN jsonb_build_object('success', true, 'already_paid', true, 'new_balance', coalesce(v_wallet.balance, 0));
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'invoice_already_paid');
  END IF;
  IF v_invoice.status <> 'issued' OR v_invoice.locked OR v_invoice.total <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invoice_not_payable');
  END IF;

  INSERT INTO public.customer_wallets(customer_id) VALUES (auth.uid()) ON CONFLICT (customer_id) DO NOTHING;
  SELECT * INTO v_wallet FROM public.customer_wallets WHERE customer_id = auth.uid() FOR UPDATE;
  v_before := v_wallet.balance;
  IF v_before < v_invoice.total THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_balance',
      'required', v_invoice.total, 'available', v_before, 'shortfall', v_invoice.total - v_before);
  END IF;

  v_after := v_before - v_invoice.total;
  UPDATE public.customer_wallets SET balance = v_after, updated_at = now() WHERE customer_id = auth.uid();
  INSERT INTO public.customer_wallet_transactions(
    customer_id, type, amount, balance_before, balance_after, invoice_id,
    idempotency_key, description
  ) VALUES (
    auth.uid(), 'invoice_payment', -v_invoice.total, v_before, v_after, v_invoice.id,
    'invoice:' || v_invoice.id::text, 'دفع فاتورة الطلب من المحفظة'
  );
  UPDATE public.invoices SET status = 'paid', locked = true, paid_at = now(), payment_method = 'wallet'
    WHERE id = v_invoice.id;
  UPDATE public.orders SET status = 'completed', completed_at = now() WHERE id = v_invoice.order_id;
  UPDATE public.profiles SET technician_status = 'available'
    WHERE id = v_invoice.technician_id
      AND NOT EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.technician_id = v_invoice.technician_id
          AND o.status IN ('accepted','en_route','arrived','in_progress','work_done','invoice_issued','awaiting_payment')
          AND o.id <> v_invoice.order_id
      );
  UPDATE public.wallets SET
    total_earnings = COALESCE(total_earnings, 0) + (v_invoice.total - v_invoice.commission_amount),
    updated_at = now()
    WHERE technician_id = v_invoice.technician_id;
  RETURN jsonb_build_object('success', true, 'new_balance', v_after, 'invoice_id', v_invoice.id);
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_customer_wallet() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_customer_recharge_request(text, numeric, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.find_customers_for_agent(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.agent_topup_customer(uuid, numeric, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pay_invoice_from_customer_wallet(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_image_url_referenced(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.approve_recharge(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reject_recharge(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_customer_wallet() TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_customer_recharge_request(text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.find_customers_for_agent(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.agent_topup_customer(uuid, numeric, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pay_invoice_from_customer_wallet(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_recharge(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_recharge(uuid, uuid, text) TO authenticated;
