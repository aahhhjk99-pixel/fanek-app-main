-- FANEK production reconciliation: additive/idempotent fixes confirmed against live schema.
-- No existing rows are deleted and all financial mutations remain SECURITY DEFINER + authenticated-only.

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS type text,
  ADD COLUMN IF NOT EXISTS data jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS push_sent_at timestamptz;

ALTER TABLE public.recharge_requests
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.recharge_requests ALTER COLUMN technician_id DROP NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='recharge_requests_exactly_one_owner' AND conrelid='public.recharge_requests'::regclass) THEN
    ALTER TABLE public.recharge_requests ADD CONSTRAINT recharge_requests_exactly_one_owner CHECK ((technician_id IS NOT NULL) <> (customer_id IS NOT NULL));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.customer_wallets (
  customer_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  balance numeric(12,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.customer_wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('recharge','agent_recharge','invoice_payment','refund','admin_adjustment')),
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
ALTER TABLE public.agent_operations
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE public.agent_operations ALTER COLUMN technician_id DROP NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='agent_operations_exactly_one_recipient' AND conrelid='public.agent_operations'::regclass) THEN
    ALTER TABLE public.agent_operations ADD CONSTRAINT agent_operations_exactly_one_recipient CHECK ((technician_id IS NOT NULL) <> (customer_id IS NOT NULL));
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS agent_operations_request_id_once ON public.agent_operations(request_id) WHERE request_id IS NOT NULL;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'cash';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='invoices_payment_method_allowed' AND conrelid='public.invoices'::regclass) THEN
    ALTER TABLE public.invoices ADD CONSTRAINT invoices_payment_method_allowed CHECK (payment_method IN ('cash','wallet'));
  END IF;
END $$;

-- The deployed schema predates recharge ledger entries; retain existing rows and widen the allowed type set.
ALTER TABLE public.financial_ledger DROP CONSTRAINT IF EXISTS financial_ledger_type_check;
ALTER TABLE public.financial_ledger ADD CONSTRAINT financial_ledger_type_check CHECK (type IN ('earnings','commission','signup_bonus','admin_credit','admin_debit','payout','recharge'));

ALTER TABLE public.customer_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_wallet_transactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.customer_wallets FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.customer_wallet_transactions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.customer_wallets, public.customer_wallet_transactions TO authenticated;
DROP POLICY IF EXISTS customer_wallet_select_owner_admin ON public.customer_wallets;
CREATE POLICY customer_wallet_select_owner_admin ON public.customer_wallets FOR SELECT TO authenticated USING (auth.uid() = customer_id OR public.current_user_is_admin());
DROP POLICY IF EXISTS customer_wallet_transactions_select_owner_admin ON public.customer_wallet_transactions;
CREATE POLICY customer_wallet_transactions_select_owner_admin ON public.customer_wallet_transactions FOR SELECT TO authenticated USING (auth.uid() = customer_id OR public.current_user_is_admin());

-- Technician wallets are read-only to clients; all writes go through audited RPCs.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.wallets FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS wallets_insert_owner ON public.wallets;
DROP POLICY IF EXISTS wallets_update_owner_admin ON public.wallets;
DROP POLICY IF EXISTS wallets_insert_owner_admin ON public.wallets;
DROP POLICY IF EXISTS wallets_update_owner ON public.wallets;

CREATE OR REPLACE FUNCTION public.ensure_customer_wallet()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w public.customer_wallets%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='customer') THEN RAISE EXCEPTION 'customer authorization required'; END IF;
  INSERT INTO public.customer_wallets(customer_id) VALUES (auth.uid()) ON CONFLICT DO NOTHING;
  SELECT * INTO w FROM public.customer_wallets WHERE customer_id=auth.uid();
  RETURN jsonb_build_object('success',true,'balance',w.balance);
END; $$;

CREATE OR REPLACE FUNCTION public.create_customer_recharge_request(p_company text,p_voucher_value numeric,p_voucher_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE rid uuid; code text:=trim(coalesce(p_voucher_code,''));
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='customer') THEN RAISE EXCEPTION 'customer authorization required'; END IF;
  IF p_company NOT IN ('libyana','al_madar') OR p_voucher_value IS NULL OR p_voucher_value<=0 OR p_voucher_value>1000 OR length(code)<4 OR length(code)>80 THEN RAISE EXCEPTION 'invalid recharge details'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_company||':'||lower(code),0));
  IF EXISTS (SELECT 1 FROM public.recharge_requests WHERE company=p_company AND lower(trim(voucher_code))=lower(code) AND status IN ('pending','approved')) THEN RAISE EXCEPTION 'voucher code already submitted'; END IF;
  INSERT INTO public.recharge_requests(technician_id,customer_id,company,voucher_value,voucher_code,status) VALUES (NULL,auth.uid(),p_company,p_voucher_value,code,'pending') RETURNING id INTO rid;
  RETURN jsonb_build_object('success',true,'request_id',rid);
END; $$;

CREATE OR REPLACE FUNCTION public.agent_topup_customer(p_customer_id uuid,p_amount numeric,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE aid uuid:=auth.uid(); aw public.agent_wallets%ROWTYPE; cw public.customer_wallets%ROWTYPE; op public.agent_operations%ROWTYPE; a public.agents%ROWTYPE; before_balance numeric; after_balance numeric; opid uuid; daily numeric;
BEGIN
  IF aid IS NULL OR p_request_id IS NULL OR p_amount IS NULL OR p_amount<=0 THEN RAISE EXCEPTION 'invalid agent recharge'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
  SELECT * INTO op FROM public.agent_operations WHERE request_id=p_request_id;
  IF FOUND THEN IF op.agent_id IS DISTINCT FROM aid OR op.customer_id IS DISTINCT FROM p_customer_id OR op.amount IS DISTINCT FROM p_amount THEN RAISE EXCEPTION 'idempotency key payload mismatch'; END IF; SELECT balance INTO after_balance FROM public.customer_wallets WHERE customer_id=p_customer_id; RETURN jsonb_build_object('success',true,'duplicate',true,'operation_id',op.id,'new_balance',coalesce(after_balance,0)); END IF;
  SELECT * INTO a FROM public.agents WHERE id=aid AND status='active' FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'agent is not active'; END IF;
  IF p_amount>coalesce(a.operation_limit,500) THEN RAISE EXCEPTION 'operation limit exceeded'; END IF;
  SELECT coalesce(sum(amount),0) INTO daily FROM public.agent_operations WHERE agent_id=aid AND status='completed' AND created_at::date=current_date; IF daily+p_amount>coalesce(a.daily_limit,5000) THEN RAISE EXCEPTION 'daily agent limit exceeded'; END IF;
  SELECT * INTO aw FROM public.agent_wallets WHERE agent_id=aid FOR UPDATE; IF NOT FOUND OR aw.balance<p_amount THEN RAISE EXCEPTION 'insufficient agent balance'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_customer_id AND role='customer') THEN RAISE EXCEPTION 'customer not found'; END IF;
  INSERT INTO public.customer_wallets(customer_id) VALUES(p_customer_id) ON CONFLICT DO NOTHING; SELECT * INTO cw FROM public.customer_wallets WHERE customer_id=p_customer_id FOR UPDATE; before_balance:=cw.balance; after_balance:=before_balance+p_amount;
  UPDATE public.agent_wallets SET balance=balance-p_amount,updated_at=now() WHERE agent_id=aid; UPDATE public.customer_wallets SET balance=after_balance,updated_at=now() WHERE customer_id=p_customer_id;
  INSERT INTO public.agent_operations(agent_id,technician_id,customer_id,amount,status,note,processed_at,request_id) VALUES(aid,NULL,p_customer_id,p_amount,'completed','شحن محفظة زبون',now(),p_request_id) RETURNING id INTO opid;
  INSERT INTO public.customer_wallet_transactions(customer_id,type,amount,balance_before,balance_after,agent_operation_id,idempotency_key,description) VALUES(p_customer_id,'agent_recharge',p_amount,before_balance,after_balance,opid,'agent:'||p_request_id::text,'شحن من وكيل فنّيك');
  INSERT INTO public.audit_log(actor_id,action,entity_type,entity_id,new_value) VALUES(aid,'agent_customer_topup','customer_wallet',p_customer_id::text,jsonb_build_object('amount',p_amount,'operation_id',opid));
  RETURN jsonb_build_object('success',true,'operation_id',opid,'new_balance',after_balance,'agent_balance',aw.balance-p_amount);
END; $$;

CREATE OR REPLACE FUNCTION public.agent_recharge_technician(p_technician_id uuid,p_amount numeric,p_request_id uuid,p_note text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE aid uuid:=auth.uid(); a public.agents%ROWTYPE; aw public.agent_wallets%ROWTYPE; w public.wallets%ROWTYPE; op public.agent_operations%ROWTYPE; before_balance numeric; after_balance numeric; daily numeric; opid uuid;
BEGIN
  IF aid IS NULL OR p_request_id IS NULL OR p_amount IS NULL OR p_amount<=0 THEN RAISE EXCEPTION 'invalid agent recharge'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_request_id::text,0)); SELECT * INTO op FROM public.agent_operations WHERE request_id=p_request_id;
  IF FOUND THEN IF op.agent_id IS DISTINCT FROM aid OR op.technician_id IS DISTINCT FROM p_technician_id OR op.amount IS DISTINCT FROM p_amount THEN RAISE EXCEPTION 'idempotency key payload mismatch'; END IF; RETURN jsonb_build_object('success',true,'duplicate',true,'operation_id',op.id); END IF;
  SELECT * INTO a FROM public.agents WHERE id=aid AND status='active' FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'agent is not active'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_technician_id AND role='technician') THEN RAISE EXCEPTION 'technician not found'; END IF;
  IF p_amount>coalesce(a.operation_limit,500) THEN RAISE EXCEPTION 'operation limit exceeded'; END IF;
  SELECT coalesce(sum(amount),0) INTO daily FROM public.agent_operations WHERE agent_id=aid AND status='completed' AND created_at::date=current_date; IF daily+p_amount>coalesce(a.daily_limit,5000) THEN RAISE EXCEPTION 'daily agent limit exceeded'; END IF;
  SELECT * INTO aw FROM public.agent_wallets WHERE agent_id=aid FOR UPDATE; IF NOT FOUND OR aw.balance<p_amount THEN RAISE EXCEPTION 'insufficient agent balance'; END IF;
  INSERT INTO public.wallets(technician_id,balance) VALUES(p_technician_id,0) ON CONFLICT(technician_id) DO NOTHING; SELECT * INTO w FROM public.wallets WHERE technician_id=p_technician_id FOR UPDATE; before_balance:=w.balance; after_balance:=before_balance+p_amount;
  UPDATE public.agent_wallets SET balance=balance-p_amount,updated_at=now() WHERE agent_id=aid; UPDATE public.wallets SET balance=after_balance,updated_at=now() WHERE id=w.id;
  INSERT INTO public.financial_ledger(wallet_id,technician_id,type,amount,balance_before,balance_after,description) VALUES(w.id,p_technician_id,'recharge',p_amount,before_balance,after_balance,coalesce(nullif(trim(p_note),''),'شحن من وكيل فنّيك'));
  INSERT INTO public.agent_operations(agent_id,technician_id,customer_id,amount,status,note,processed_at,request_id) VALUES(aid,p_technician_id,NULL,p_amount,'completed',coalesce(nullif(trim(p_note),''),'شحن محفظة فني'),now(),p_request_id) RETURNING id INTO opid;
  INSERT INTO public.audit_log(actor_id,action,entity_type,entity_id,new_value) VALUES(aid,'agent_technician_topup','technician_wallet',p_technician_id::text,jsonb_build_object('amount',p_amount,'operation_id',opid));
  RETURN jsonb_build_object('success',true,'operation_id',opid,'new_balance',after_balance,'agent_balance',aw.balance-p_amount);
END; $$;

-- Preserve the legacy RPC signature while routing it through the corrected implementation.
CREATE OR REPLACE FUNCTION public.agent_topup_technician(p_agent_id uuid,p_technician_id uuid,p_amount numeric,p_confirm_code text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid()<>p_agent_id THEN RAISE EXCEPTION 'unauthorized'; END IF;
  -- The live schema has no confirmation-code columns; do not trust a client-supplied code.
  RETURN public.agent_recharge_technician(p_technician_id,p_amount,gen_random_uuid(),'شحن فني عبر الوكيل');
END; $$;

CREATE OR REPLACE FUNCTION public.pay_invoice_from_customer_wallet(p_invoice_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i public.invoices%ROWTYPE; w public.customer_wallets%ROWTYPE; before_balance numeric; after_balance numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication required'; END IF;
  SELECT * INTO i FROM public.invoices WHERE id=p_invoice_id FOR UPDATE; IF NOT FOUND OR i.customer_id<>auth.uid() THEN RAISE EXCEPTION 'customer authorization required'; END IF;
  IF i.status='paid' AND i.payment_method='wallet' THEN SELECT * INTO w FROM public.customer_wallets WHERE customer_id=auth.uid(); RETURN jsonb_build_object('success',true,'already_paid',true,'new_balance',coalesce(w.balance,0)); END IF;
  IF i.status<>'issued' OR i.locked OR i.total<=0 THEN RETURN jsonb_build_object('success',false,'error','invoice_not_payable'); END IF;
  INSERT INTO public.customer_wallets(customer_id) VALUES(auth.uid()) ON CONFLICT DO NOTHING; SELECT * INTO w FROM public.customer_wallets WHERE customer_id=auth.uid() FOR UPDATE; before_balance:=w.balance;
  IF before_balance<i.total THEN RETURN jsonb_build_object('success',false,'error','insufficient_balance','required',i.total,'available',before_balance); END IF;
  after_balance:=before_balance-i.total; UPDATE public.customer_wallets SET balance=after_balance,updated_at=now() WHERE customer_id=auth.uid();
  INSERT INTO public.customer_wallet_transactions(customer_id,type,amount,balance_before,balance_after,invoice_id,idempotency_key,description) VALUES(auth.uid(),'invoice_payment',-i.total,before_balance,after_balance,i.id,'invoice:'||i.id::text,'دفع فاتورة من محفظة الزبون');
  UPDATE public.invoices SET status='paid',locked=true,paid_at=now(),payment_method='wallet' WHERE id=i.id; UPDATE public.orders SET status='completed',completed_at=now() WHERE id=i.order_id;
  UPDATE public.wallets SET total_earnings=coalesce(total_earnings,0)+(i.total-i.commission_amount),updated_at=now() WHERE technician_id=i.technician_id;
  RETURN jsonb_build_object('success',true,'new_balance',after_balance,'invoice_id',i.id);
END; $$;

REVOKE ALL ON FUNCTION public.agent_recharge_technician(uuid,numeric,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agent_recharge_technician(uuid,numeric,uuid,text) TO authenticated;
REVOKE ALL ON FUNCTION public.agent_topup_technician(uuid,uuid,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agent_topup_technician(uuid,uuid,numeric,text) TO authenticated;
REVOKE ALL ON FUNCTION public.agent_topup_customer(uuid,numeric,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agent_topup_customer(uuid,numeric,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.pay_invoice_from_customer_wallet(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_invoice_from_customer_wallet(uuid) TO authenticated;

-- Keep one server-side Expo path. Remove the duplicated OneSignal trigger and scrub its stored key.
DROP TRIGGER IF EXISTS trigger_onesignal_push ON public.notifications;
CREATE OR REPLACE FUNCTION public.send_onesignal_push() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN RETURN NEW; END; $$;
