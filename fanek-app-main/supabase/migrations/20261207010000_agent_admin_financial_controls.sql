-- FANEK: additive admin/agent financial controls.
-- لا ينقل أو يعدل أي أرصدة موجودة تلقائياً.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS employee_code text;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_employee_code_unique
  ON public.profiles (employee_code)
  WHERE employee_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.technician_financial_overrides (
  technician_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  guarantee_enabled boolean NOT NULL DEFAULT true,
  guarantee_percent numeric NOT NULL DEFAULT 2 CHECK (guarantee_percent >= 0 AND guarantee_percent <= 100),
  inspection_fee_enabled boolean NOT NULL DEFAULT true,
  inspection_fee numeric NOT NULL DEFAULT 20 CHECK (inspection_fee >= 0),
  push_enabled boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES public.profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.technician_financial_overrides ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS technician_financial_overrides_select_participant ON public.technician_financial_overrides;
CREATE POLICY technician_financial_overrides_select_participant
  ON public.technician_financial_overrides FOR SELECT TO authenticated
  USING (
    technician_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

CREATE OR REPLACE FUNCTION public.admin_adjust_agent_wallet(
  p_agent_id uuid,
  p_amount numeric,
  p_reason text,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor public.profiles%rowtype;
  v_agent public.agents%rowtype;
  v_wallet public.agent_wallets%rowtype;
  v_before numeric;
  v_after numeric;
  v_existing public.agent_transactions%rowtype;
  v_tx uuid;
BEGIN
  SELECT * INTO v_actor FROM public.profiles WHERE id = auth.uid();
  IF v_actor.role <> 'admin' THEN RAISE EXCEPTION 'admin_only' USING errcode = '42501'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 100000 THEN RAISE EXCEPTION 'invalid_amount' USING errcode = '22023'; END IF;
  IF p_request_id IS NULL OR length(trim(p_request_id)) < 8 THEN RAISE EXCEPTION 'request_id_required' USING errcode = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.agent_transactions WHERE idempotency_key = p_request_id) THEN
    SELECT * INTO v_existing FROM public.agent_transactions WHERE idempotency_key = p_request_id LIMIT 1;
    IF v_existing.agent_id <> p_agent_id OR v_existing.amount <> p_amount THEN RAISE EXCEPTION 'idempotency_mismatch' USING errcode = '23505'; END IF;
    RETURN jsonb_build_object('ok', true, 'duplicate', true, 'agent_balance', v_existing.balance_after);
  END IF;
  SELECT * INTO v_agent FROM public.agents WHERE id = p_agent_id FOR UPDATE;
  IF NOT FOUND OR v_agent.status <> 'active' THEN RAISE EXCEPTION 'agent_not_active' USING errcode = '22023'; END IF;
  INSERT INTO public.agent_wallets(agent_id, balance) VALUES (p_agent_id, 0) ON CONFLICT (agent_id) DO NOTHING;
  SELECT * INTO v_wallet FROM public.agent_wallets WHERE agent_id = p_agent_id FOR UPDATE;
  v_before := v_wallet.balance;
  v_after := v_before + p_amount;
  UPDATE public.agent_wallets SET balance = v_after, updated_at = now() WHERE agent_id = p_agent_id;
  INSERT INTO public.agent_transactions(agent_id, technician_id, type, amount, balance_before, balance_after, idempotency_key, actor_id, note)
  VALUES (p_agent_id, NULL, 'admin_credit', p_amount, v_before, v_after, p_request_id, auth.uid(), coalesce(trim(p_reason), 'شحن من الإدارة'))
  RETURNING id INTO v_tx;
  INSERT INTO public.audit_logs(actor_id, action, target_type, target_id, reason, before_data, after_data)
  VALUES (auth.uid(), 'admin.agent_wallet_credit', 'agent_wallet', p_agent_id::text, p_reason,
    jsonb_build_object('balance', v_before), jsonb_build_object('balance', v_after, 'amount', p_amount, 'transaction_id', v_tx));
  RETURN jsonb_build_object('ok', true, 'duplicate', false, 'agent_balance', v_after, 'amount', p_amount, 'transaction_id', v_tx);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_adjust_agent_wallet(uuid, numeric, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_adjust_agent_wallet(uuid, numeric, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_technician_financial_override(
  p_technician_id uuid,
  p_guarantee_enabled boolean,
  p_guarantee_percent numeric,
  p_inspection_fee_enabled boolean,
  p_inspection_fee numeric,
  p_push_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_actor public.profiles%rowtype;
BEGIN
  SELECT * INTO v_actor FROM public.profiles WHERE id = auth.uid();
  IF v_actor.role <> 'admin' THEN RAISE EXCEPTION 'admin_only' USING errcode = '42501'; END IF;
  IF p_guarantee_percent < 0 OR p_guarantee_percent > 100 OR p_inspection_fee < 0 THEN RAISE EXCEPTION 'invalid_financial_settings' USING errcode = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_technician_id AND role = 'technician') THEN RAISE EXCEPTION 'technician_not_found' USING errcode = '22023'; END IF;
  INSERT INTO public.technician_financial_overrides(technician_id, guarantee_enabled, guarantee_percent, inspection_fee_enabled, inspection_fee, push_enabled, updated_by, updated_at)
  VALUES (p_technician_id, p_guarantee_enabled, p_guarantee_percent, p_inspection_fee_enabled, p_inspection_fee, p_push_enabled, auth.uid(), now())
  ON CONFLICT (technician_id) DO UPDATE SET guarantee_enabled = excluded.guarantee_enabled, guarantee_percent = excluded.guarantee_percent, inspection_fee_enabled = excluded.inspection_fee_enabled, inspection_fee = excluded.inspection_fee, push_enabled = excluded.push_enabled, updated_by = auth.uid(), updated_at = now();
  RETURN jsonb_build_object('ok', true, 'technician_id', p_technician_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_technician_financial_override(uuid, boolean, numeric, boolean, numeric, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_technician_financial_override(uuid, boolean, numeric, boolean, numeric, boolean) TO authenticated;

-- تفعيل القواعد المطلوبة بقيم واضحة، دون تعديل أي محفظة أو سجل مالي.
INSERT INTO public.app_settings(key, value, updated_at)
VALUES
  ('guarantee', '{"enabled":true,"hold_percent":2,"duration_days":7,"max_compensation_fixed":0,"max_compensation_percent":100}'::jsonb, now()),
  ('inspection_fees', '{"enabled":true,"default_amount":20,"commission_rate":0,"commission_enabled":false}'::jsonb, now()),
  ('agent_recharge', '{"enabled":true,"daily_limit":1000,"operation_limit":500}'::jsonb, now()),
  ('technician_levels', '{"enabled":true,"demotion_grace_days":7,"evaluation_window_days":30}'::jsonb, now())
ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now();
