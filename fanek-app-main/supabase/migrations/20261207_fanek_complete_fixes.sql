-- ============================================================================
-- فنّيك FANEK — ملف SQL كامل للإصلاحات الحرجة + الميزات المتفق عليها
-- تاريخ: 2026-12-07
-- نفّذ على staging أولاً بعد نسخة احتياطية.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0) امتدادات مساعدة
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1) أعمدة إضافية آمنة (idempotent)
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS tech_badge text CHECK (tech_badge IS NULL OR tech_badge IN ('bronze','silver','gold')),
  ADD COLUMN IF NOT EXISTS level_code text,
  ADD COLUMN IF NOT EXISTS average_rating numeric(3,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS review_count integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS push_token text;

ALTER TABLE public.wallets
  ADD COLUMN IF NOT EXISTS held_balance numeric(12,2) DEFAULT 0 NOT NULL;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS cancellation_reason text,
  ADD COLUMN IF NOT EXISTS visit_fee numeric(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS price_modification_pending boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS proposed_price numeric(12,2),
  ADD COLUMN IF NOT EXISTS price_mod_reason text;

-- إعدادات التطبيق
CREATE TABLE IF NOT EXISTS public.app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz DEFAULT now()
);

-- The original support-settings table may already exist with a different
-- shape. Keep its columns and add the financial settings columns safely.
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS key text,
  ADD COLUMN IF NOT EXISTS value jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS app_settings_key_unique
  ON public.app_settings (key);

INSERT INTO public.app_settings (key, value) VALUES
  ('visit_fee', '15'::jsonb),
  ('fanek_hold_percent', '10'::jsonb),
  ('fanek_hold_days', '3'::jsonb),
  ('min_wallet_to_accept', '5'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2) الوكلاء وعمليات الشحن
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.agents (
  id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_name text NOT NULL DEFAULT 'وكيل فنّيك',
  region text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','disabled')),
  commission_rate numeric(5,2) DEFAULT 0,
  daily_limit numeric(12,2) DEFAULT 5000,
  operation_limit numeric(12,2) DEFAULT 500,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.agent_wallets (
  agent_id uuid PRIMARY KEY REFERENCES public.agents(id) ON DELETE CASCADE,
  balance numeric(12,2) NOT NULL DEFAULT 0,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.agent_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.agents(id),
  technician_id uuid NOT NULL REFERENCES public.profiles(id),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','completed')),
  note text,
  created_at timestamptz DEFAULT now(),
  processed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_agent_ops_agent ON public.agent_operations(agent_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 3) سجل تدقيق الأدمن
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id),
  action text NOT NULL,
  entity_type text,
  entity_id text,
  old_value jsonb,
  new_value jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON public.audit_log(created_at DESC);

-- ---------------------------------------------------------------------------
-- 4) حماية إنشاء البروفايل (منع التلاعب بالحقول الحساسة من العميل)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_profile_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- لا يُسمح للعميل بفرض عمولة أو توثيق معتمد أو دور أدمن
  IF TG_OP = 'INSERT' THEN
    IF NEW.role IS NULL OR NEW.role NOT IN ('customer','technician') THEN
      -- السماح فقط إذا كان الإدراج من service role أو أدمن موجود
      IF auth.uid() IS NOT NULL AND NEW.id = auth.uid() THEN
        IF NEW.role IS DISTINCT FROM 'customer' AND NEW.role IS DISTINCT FROM 'technician' THEN
          NEW.role := 'customer';
        END IF;
      END IF;
    END IF;
    IF NEW.id = auth.uid() THEN
      NEW.commission_rate := COALESCE(NEW.commission_rate, 15);
      IF NEW.role = 'technician' THEN
        NEW.verification_status := COALESCE(NEW.verification_status, 'pending');
      ELSE
        NEW.verification_status := COALESCE(NEW.verification_status, 'approved');
      END IF;
      -- منع فرض approved لفني جديد من العميل
      IF NEW.role = 'technician' AND NEW.verification_status = 'approved' THEN
        NEW.verification_status := 'pending';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_insert ON public.profiles;
CREATE TRIGGER trg_guard_profile_insert
  BEFORE INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_insert();

-- ---------------------------------------------------------------------------
-- 5) RPC: إنشاء طلب ذري (اختيار أقرب فني + حجز)
-- ---------------------------------------------------------------------------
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
  v_tech_id uuid;
  v_order_id uuid;
  v_min_balance numeric;
  v_active int;
BEGIN
  IF v_customer_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'غير مصرح');
  END IF;

  SELECT count(*) INTO v_active
  FROM orders
  WHERE customer_id = v_customer_id
    AND status NOT IN ('completed','cancelled');

  IF v_active > 0 THEN
    RETURN jsonb_build_object('success', false, 'message', 'لديك طلب نشط بالفعل');
  END IF;

  SELECT COALESCE((value::text)::numeric, 5) INTO v_min_balance
  FROM app_settings WHERE key = 'min_wallet_to_accept';

  -- أقرب فني نشط موثّق لنفس الخدمة/التخصص مع رصيد كافٍ
  SELECT p.id INTO v_tech_id
  FROM profiles p
  JOIN wallets w ON w.technician_id = p.id
  WHERE p.role = 'technician'
    AND p.verification_status = 'approved'
    AND p.account_status = 'active'
    AND p.technician_status = 'available'
    AND w.balance >= v_min_balance
    AND p.location_lat IS NOT NULL
    AND p.location_lng IS NOT NULL
    AND (
      6371 * acos(
        least(1.0, greatest(-1.0,
          cos(radians(p_customer_lat)) * cos(radians(p.location_lat)) *
          cos(radians(p.location_lng) - radians(p_customer_lng)) +
          sin(radians(p_customer_lat)) * sin(radians(p.location_lat))
        ))
      )
    ) <= p_max_distance_km
  ORDER BY
    6371 * acos(
      least(1.0, greatest(-1.0,
        cos(radians(p_customer_lat)) * cos(radians(p.location_lat)) *
        cos(radians(p.location_lng) - radians(p_customer_lng)) +
        sin(radians(p_customer_lat)) * sin(radians(p.location_lat))
      ))
    )
  LIMIT 1
  FOR UPDATE OF p SKIP LOCKED;

  IF v_tech_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'لا يتوفر فني بالقرب منك حالياً');
  END IF;

  INSERT INTO orders (
    customer_id, technician_id, service_id, status, accepted_at,
    location_lat, location_lng, location_address, description
  ) VALUES (
    v_customer_id, v_tech_id, p_service_id, 'accepted', now(),
    p_customer_lat, p_customer_lng,
    COALESCE(p_address, 'طرابلس، ليبيا'),
    COALESCE(p_description, '')
  )
  RETURNING id INTO v_order_id;

  UPDATE profiles SET technician_status = 'busy' WHERE id = v_tech_id;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_order_id,
    'technician_id', v_tech_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_order TO authenticated;

-- ---------------------------------------------------------------------------
-- 6) RPC: فتح نزاع
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.open_dispute(
  p_order_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order orders%ROWTYPE;
  v_invoice invoices%ROWTYPE;
  v_dispute_id uuid;
BEGIN
  IF v_uid IS NULL OR length(trim(p_reason)) < 3 THEN
    RETURN jsonb_build_object('success', false, 'message', 'بيانات غير كافية');
  END IF;

  SELECT * INTO v_order FROM orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'الطلب غير موجود');
  END IF;
  IF v_order.customer_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'message', 'غير مصرح');
  END IF;

  SELECT * INTO v_invoice FROM invoices WHERE order_id = p_order_id ORDER BY created_at DESC LIMIT 1;

  INSERT INTO disputes (order_id, invoice_id, customer_id, reason, status)
  VALUES (p_order_id, v_invoice.id, v_uid, trim(p_reason), 'open')
  RETURNING id INTO v_dispute_id;

  UPDATE orders SET status = 'disputed' WHERE id = p_order_id;
  IF v_invoice.id IS NOT NULL THEN
    UPDATE invoices SET status = 'frozen', locked = true WHERE id = v_invoice.id;
  END IF;

  RETURN jsonb_build_object('success', true, 'dispute_id', v_dispute_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.open_dispute TO authenticated;

-- ---------------------------------------------------------------------------
-- 7) RPC: إصدار فاتورة + خصم عمولة + حجز ضمان فنّيك
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.issue_invoice(
  p_order_id uuid,
  p_labor_cost numeric,
  p_parts_cost numeric DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order orders%ROWTYPE;
  v_profile profiles%ROWTYPE;
  v_total numeric;
  v_commission numeric;
  v_rate numeric;
  v_hold_pct numeric;
  v_hold numeric;
  v_invoice_id uuid;
  v_wallet wallets%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'غير مصرح');
  END IF;

  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.technician_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'message', 'غير مصرح أو الطلب غير موجود');
  END IF;
  IF v_order.status NOT IN ('work_done', 'in_progress', 'arrived') THEN
    RETURN jsonb_build_object('success', false, 'message', 'حالة الطلب لا تسمح بإصدار فاتورة');
  END IF;

  v_total := COALESCE(p_labor_cost, 0) + COALESCE(p_parts_cost, 0);
  IF v_total <= 0 THEN
    RETURN jsonb_build_object('success', false, 'message', 'المبلغ غير صالح');
  END IF;

  SELECT * INTO v_profile FROM profiles WHERE id = v_uid;
  v_rate := COALESCE(v_profile.commission_rate, 15);
  IF v_profile.commission_exempt AND (v_profile.commission_exempt_until IS NULL OR v_profile.commission_exempt_until > now()) THEN
    v_rate := 0;
  END IF;
  v_commission := round(v_total * v_rate / 100.0, 2);

  SELECT COALESCE((value::text)::numeric, 10) INTO v_hold_pct FROM app_settings WHERE key = 'fanek_hold_percent';
  v_hold := round((v_total - v_commission) * v_hold_pct / 100.0, 2);

  SELECT * INTO v_wallet FROM wallets WHERE technician_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'محفظة غير موجودة');
  END IF;
  IF v_wallet.balance < v_commission THEN
    RETURN jsonb_build_object('success', false, 'message', 'رصيد المحفظة غير كافٍ لخصم العمولة');
  END IF;

  INSERT INTO invoices (
    order_id, technician_id, customer_id, labor_cost, parts_cost, total,
    commission_amount, status, locked
  ) VALUES (
    p_order_id, v_uid, v_order.customer_id, p_labor_cost, COALESCE(p_parts_cost,0), v_total,
    v_commission, 'issued', false
  ) RETURNING id INTO v_invoice_id;

  -- خصم العمولة + حجز الضمان
  UPDATE wallets SET
    balance = balance - v_commission,
    held_balance = COALESCE(held_balance, 0) + v_hold,
    total_commission = COALESCE(total_commission, 0) + v_commission,
    updated_at = now()
  WHERE technician_id = v_uid;

  -- دفتر
  INSERT INTO ledger_entries (
    transaction_id, wallet_id, technician_id, order_id, invoice_id,
    type, amount, balance_before, balance_after, description
  ) VALUES (
    gen_random_uuid()::text, v_wallet.id, v_uid, p_order_id, v_invoice_id,
    'commission', -v_commission, v_wallet.balance, v_wallet.balance - v_commission,
    'خصم عمولة المنصة'
  );

  UPDATE orders SET status = 'invoice_issued' WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', v_invoice_id,
    'total', v_total,
    'commission', v_commission,
    'held', v_hold
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.issue_invoice TO authenticated;

-- ---------------------------------------------------------------------------
-- 8) RPC: تأكيد الدفع من الزبون
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_payment(p_invoice_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_inv invoices%ROWTYPE;
BEGIN
  SELECT * INTO v_inv FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'فاتورة غير موجودة');
  END IF;
  IF v_inv.customer_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'message', 'غير مصرح');
  END IF;
  IF v_inv.status IN ('paid', 'frozen', 'cancelled') THEN
    RETURN jsonb_build_object('success', false, 'message', 'الفاتورة غير قابلة للتأكيد');
  END IF;

  UPDATE invoices SET status = 'paid', paid_at = now() WHERE id = p_invoice_id;
  UPDATE orders SET status = 'completed', completed_at = now() WHERE id = v_inv.order_id;
  UPDATE profiles SET technician_status = 'available'
  WHERE id = v_inv.technician_id
    AND NOT EXISTS (
      SELECT 1 FROM orders o
      WHERE o.technician_id = v_inv.technician_id
        AND o.status IN ('accepted','en_route','arrived','in_progress','work_done','invoice_issued','awaiting_payment')
        AND o.id <> v_inv.order_id
    );

  -- إضافة الأرباح (الصافي بعد العمولة) — العمولة خُصمت عند الإصدار
  UPDATE wallets SET
    total_earnings = COALESCE(total_earnings, 0) + (v_inv.total - v_inv.commission_amount),
    updated_at = now()
  WHERE technician_id = v_inv.technician_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.confirm_payment TO authenticated;

-- ---------------------------------------------------------------------------
-- 9) RPC: إلغاء طلب + رسوم معاينة اختيارية
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_order(p_order_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order orders%ROWTYPE;
  v_visit_fee numeric := 0;
  v_settings_fee numeric;
BEGIN
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'الطلب غير موجود');
  END IF;
  IF v_uid IS DISTINCT FROM v_order.customer_id AND v_uid IS DISTINCT FROM v_order.technician_id THEN
    RETURN jsonb_build_object('success', false, 'message', 'غير مصرح');
  END IF;
  IF v_order.status IN ('completed','cancelled') THEN
    RETURN jsonb_build_object('success', false, 'message', 'لا يمكن إلغاء هذا الطلب');
  END IF;

  -- رسوم معاينة إذا وصل الفني ثم أُلغي
  IF v_order.status IN ('arrived','in_progress','work_done','invoice_issued') THEN
    SELECT COALESCE((value::text)::numeric, 15) INTO v_settings_fee FROM app_settings WHERE key = 'visit_fee';
    v_visit_fee := COALESCE(v_settings_fee, 15);
  END IF;

  UPDATE orders SET
    status = 'cancelled',
    cancellation_reason = trim(p_reason),
    visit_fee = v_visit_fee
  WHERE id = p_order_id;

  IF v_order.technician_id IS NOT NULL THEN
    UPDATE profiles SET technician_status = 'available' WHERE id = v_order.technician_id;
    IF v_visit_fee > 0 THEN
      UPDATE wallets SET
        balance = balance + v_visit_fee,
        total_earnings = COALESCE(total_earnings, 0) + v_visit_fee,
        updated_at = now()
      WHERE technician_id = v_order.technician_id;
    END IF;
  END IF;

  RETURN jsonb_build_object('success', true, 'visit_fee', v_visit_fee);
END;
$$;

GRANT EXECUTE ON FUNCTION public.cancel_order TO authenticated;

-- ---------------------------------------------------------------------------
-- 10) RPC: طلب تعديل السعر
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_price_modification(
  p_order_id uuid,
  p_new_price numeric,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.technician_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'message', 'غير مصرح');
  END IF;
  IF p_new_price IS NULL OR p_new_price <= 0 OR length(trim(p_reason)) < 3 THEN
    RETURN jsonb_build_object('success', false, 'message', 'بيانات غير صالحة');
  END IF;

  UPDATE orders SET
    price_modification_pending = true,
    proposed_price = p_new_price,
    price_mod_reason = trim(p_reason)
  WHERE id = p_order_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_price_modification TO authenticated;


-- ---------------------------------------------------------------------------
-- 10b) RPC: رد الزبون على طلب تعديل السعر
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.respond_price_modification(
  p_order_id uuid,
  p_accept boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'الطلب غير موجود');
  END IF;
  IF v_order.customer_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'message', 'غير مصرح');
  END IF;
  IF COALESCE(v_order.price_modification_pending, false) IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'message', 'لا يوجد طلب تعديل معلّق');
  END IF;

  IF p_accept THEN
    -- الإبقاء على proposed_price كمرجع؛ يُستخدم عند إصدار الفاتورة إن رغبت
    UPDATE orders SET
      price_modification_pending = false,
      price_mod_reason = COALESCE(price_mod_reason, '') || ' [مقبول]'
    WHERE id = p_order_id;
  ELSE
    UPDATE orders SET
      price_modification_pending = false,
      proposed_price = null,
      price_mod_reason = null
    WHERE id = p_order_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'accepted', p_accept);
END;
$$;

GRANT EXECUTE ON FUNCTION public.respond_price_modification TO authenticated;

-- ---------------------------------------------------------------------------
-- 11) تحرير ضمان فنّيك تلقائياً بعد انتهاء المدة بدون نزاع
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.release_fanek_holds()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days int;
  v_count int := 0;
  r record;
BEGIN
  SELECT COALESCE((value::text)::int, 3) INTO v_days FROM app_settings WHERE key = 'fanek_hold_days';

  FOR r IN
    SELECT i.id AS invoice_id, i.technician_id, i.total, i.commission_amount, i.paid_at
    FROM invoices i
    JOIN orders o ON o.id = i.order_id
    WHERE i.status = 'paid'
      AND i.paid_at IS NOT NULL
      AND i.paid_at < now() - make_interval(days => v_days)
      AND o.status = 'completed'
      AND NOT EXISTS (SELECT 1 FROM disputes d WHERE d.order_id = o.id AND d.status = 'open')
  LOOP
    -- تحرير تقريبي: ننقص held_balance بنسبة الحجز الافتراضية إن بقي رصيد محجوز
    UPDATE wallets
    SET held_balance = GREATEST(0, COALESCE(held_balance, 0) - round((r.total - r.commission_amount) * 0.10, 2)),
        updated_at = now()
    WHERE technician_id = r.technician_id
      AND COALESCE(held_balance, 0) > 0;
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

-- ---------------------------------------------------------------------------
-- 12) مستويات الفنيين (برونزي/فضي/ذهبي) — تحديث دوري
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recalculate_technician_levels()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE profiles p SET
    review_count = sub.cnt,
    average_rating = sub.avg_rating,
    tech_badge = CASE
      WHEN sub.cnt >= 50 AND sub.avg_rating >= 4.7 THEN 'gold'
      WHEN sub.cnt >= 15 AND sub.avg_rating >= 4.3 THEN 'silver'
      WHEN sub.cnt >= 3 THEN 'bronze'
      ELSE COALESCE(p.tech_badge, 'bronze')
    END,
    level_code = CASE
      WHEN sub.cnt >= 50 AND sub.avg_rating >= 4.7 THEN 'gold'
      WHEN sub.cnt >= 15 AND sub.avg_rating >= 4.3 THEN 'silver'
      WHEN sub.cnt >= 3 THEN 'bronze'
      ELSE COALESCE(p.level_code, 'bronze')
    END
  FROM (
    SELECT reviewed_id AS tid,
           count(*)::int AS cnt,
           round(avg(rating)::numeric, 2) AS avg_rating
    FROM reviews
    GROUP BY reviewed_id
  ) sub
  WHERE p.id = sub.tid AND p.role = 'technician';
END;
$$;

-- ---------------------------------------------------------------------------
-- 13) شحن عبر الوكيل (محمي)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.agent_topup_technician(
  p_agent_id uuid,
  p_technician_id uuid,
  p_amount numeric,
  p_confirm_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_agent agents%ROWTYPE;
  v_aw agent_wallets%ROWTYPE;
  v_op_id uuid;
BEGIN
  IF v_uid IS NULL OR v_uid <> p_agent_id THEN
    RETURN jsonb_build_object('success', false, 'message', 'غير مصرح');
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('success', false, 'message', 'مبلغ غير صالح');
  END IF;

  SELECT * INTO v_agent FROM agents WHERE id = p_agent_id AND status = 'active';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'وكيل غير نشط');
  END IF;
  IF p_amount > COALESCE(v_agent.operation_limit, 500) THEN
    RETURN jsonb_build_object('success', false, 'message', 'تجاوز حد العملية');
  END IF;

  SELECT * INTO v_aw FROM agent_wallets WHERE agent_id = p_agent_id FOR UPDATE;
  IF NOT FOUND OR v_aw.balance < p_amount THEN
    RETURN jsonb_build_object('success', false, 'message', 'رصيد الوكيل غير كافٍ');
  END IF;

  UPDATE agent_wallets SET balance = balance - p_amount, updated_at = now() WHERE agent_id = p_agent_id;
  UPDATE wallets SET balance = balance + p_amount, updated_at = now() WHERE technician_id = p_technician_id;

  INSERT INTO agent_operations (agent_id, technician_id, amount, status, note, processed_at)
  VALUES (p_agent_id, p_technician_id, p_amount, 'completed',
          CASE WHEN p_confirm_code IS NOT NULL THEN 'رمز: ' || p_confirm_code ELSE 'شحن وكيل' END,
          now())
  RETURNING id INTO v_op_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (p_agent_id, 'agent_topup', 'wallet', p_technician_id::text,
          jsonb_build_object('amount', p_amount, 'op_id', v_op_id));

  RETURN jsonb_build_object('success', true, 'operation_id', v_op_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.agent_topup_technician TO authenticated;

-- ---------------------------------------------------------------------------
-- 14) ترحيل إيميلات auth القديمة (اختياري — راجع قبل التنفيذ)
--    يحوّل 091xxxxxxx@services.ly إلى +21891xxxxxxx@services.ly إن أمكن
-- ---------------------------------------------------------------------------
-- UPDATE auth.users
-- SET email = '+218' || substr(email, 2)
-- WHERE email ~ '^0[0-9]+@services\.ly$';
-- (علّقنا التحديث التلقائي — نفّذه يدوياً بعد المراجعة)

-- ---------------------------------------------------------------------------
-- 15) سياسات RLS أساسية للجداول الجديدة (عدّل حسب سياساتك الحالية)
-- ---------------------------------------------------------------------------
ALTER TABLE public.agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS agents_self_read ON public.agents;
CREATE POLICY agents_self_read ON public.agents FOR SELECT TO authenticated
  USING (id = auth.uid() OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

DROP POLICY IF EXISTS agent_wallets_self ON public.agent_wallets;
CREATE POLICY agent_wallets_self ON public.agent_wallets FOR SELECT TO authenticated
  USING (agent_id = auth.uid() OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

DROP POLICY IF EXISTS agent_ops_self ON public.agent_operations;
CREATE POLICY agent_ops_self ON public.agent_operations FOR SELECT TO authenticated
  USING (agent_id = auth.uid() OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

DROP POLICY IF EXISTS agent_ops_insert_self ON public.agent_operations;
CREATE POLICY agent_ops_insert_self ON public.agent_operations FOR INSERT TO authenticated
  WITH CHECK (agent_id = auth.uid());

DROP POLICY IF EXISTS app_settings_read ON public.app_settings;
CREATE POLICY app_settings_read ON public.app_settings FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS audit_admin_read ON public.audit_log;
CREATE POLICY audit_admin_read ON public.audit_log FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

-- ---------------------------------------------------------------------------
-- انتهى الملف
-- بعد التنفيذ: اختبر create_order / issue_invoice / confirm_payment / open_dispute
-- على بيئة staging ثم production.
-- ============================================================================

-- ---------------------------------------------------------------------------

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS type text,
  ADD COLUMN IF NOT EXISTS data jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS recipient_id uuid,
  ADD COLUMN IF NOT EXISTS created_by uuid;

-- 16) إشعارات تلقائية عند أحداث الطلب (صف في notifications + جاهز لـ Edge Push)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notify_order_party()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_title text;
  v_body text;
  v_recipient uuid;
  v_service_name text;
BEGIN
  SELECT name INTO v_service_name FROM services WHERE id = NEW.service_id;

  IF TG_OP = 'INSERT' THEN
    -- إشعار الفني عند إسناد طلب
    IF NEW.technician_id IS NOT NULL THEN
      INSERT INTO notifications (recipient_id, title, body, type, data)
      VALUES (
        NEW.technician_id,
        'طلب جديد',
        COALESCE('وصلك طلب: ' || v_service_name, 'وصلك طلب جديد — افتح التطبيق'),
        'order',
        jsonb_build_object('orderId', NEW.id, 'status', NEW.status)
      );
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    -- إشعار الزبون بتغير الحالة
    v_recipient := NEW.customer_id;
    v_title := 'تحديث الطلب';
    v_body := CASE NEW.status
      WHEN 'accepted' THEN 'قبل الفني طلبك وهو في الطريق قريباً'
      WHEN 'en_route' THEN 'الفني في الطريق إليك'
      WHEN 'arrived' THEN 'الفني وصل إلى موقعك'
      WHEN 'in_progress' THEN 'بدأ الفني العمل'
      WHEN 'work_done' THEN 'انتهى العمل — بانتظار الفاتورة'
      WHEN 'invoice_issued' THEN 'صدرت فاتورة — راجعها ووافق أو اعترض'
      WHEN 'completed' THEN 'اكتمل الطلب — يمكنك التقييم'
      WHEN 'cancelled' THEN 'تم إلغاء الطلب'
      WHEN 'disputed' THEN 'تم فتح نزاع على الطلب'
      ELSE 'تم تحديث حالة طلبك'
    END;
    INSERT INTO notifications (recipient_id, title, body, type, data)
    VALUES (
      v_recipient,
      v_title,
      v_body,
      'order',
      jsonb_build_object('orderId', NEW.id, 'status', NEW.status)
    );

    -- إشعار الفني عند موافقة/رفض الدفع أو النزاع
    IF NEW.technician_id IS NOT NULL AND NEW.status IN ('completed', 'disputed', 'cancelled') THEN
      INSERT INTO notifications (recipient_id, title, body, type, data)
      VALUES (
        NEW.technician_id,
        'تحديث طلبك',
        CASE NEW.status
          WHEN 'completed' THEN 'الزبون أكد الدفع واكتمل الطلب'
          WHEN 'disputed' THEN 'الزبون فتح نزاعاً على الطلب'
          ELSE 'تم إلغاء الطلب'
        END,
        'order',
        jsonb_build_object('orderId', NEW.id, 'status', NEW.status)
      );
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- لا نكسر تحديث الطلب بسبب الإشعار
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_order_party ON public.orders;
CREATE TRIGGER trg_notify_order_party
  AFTER INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.notify_order_party();

-- ملاحظة: لإرسال Expo Push من السيرفر عند إدراج notifications،
-- انشر Edge Function: supabase/functions/send-push
-- أو استخدم Database Webhook على جدول notifications.

-- ---------------------------------------------------------------------------
-- 17) وكلاء: إنشاء وتمويل + رموز شحن الفني
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS agent_topup_code text,
  ADD COLUMN IF NOT EXISTS agent_topup_code_expires timestamptz;

CREATE OR REPLACE FUNCTION public.admin_create_agent(
  p_full_name text,
  p_phone text,
  p_password text,
  p_shop_name text,
  p_region text DEFAULT 'طرابلس',
  p_commission_rate numeric DEFAULT 0,
  p_daily_limit numeric DEFAULT 5000,
  p_operation_limit numeric DEFAULT 500,
  p_initial_balance numeric DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_email text;
  v_new_id uuid;
BEGIN
  SELECT role INTO v_role FROM profiles WHERE id = v_uid;
  IF v_role IS DISTINCT FROM 'admin' THEN
    RETURN jsonb_build_object('success', false, 'message', 'صلاحية أدمن فقط');
  END IF;

  -- إنشاء المستخدم يتم عادة عبر Auth Admin API من Edge Function.
  -- هذه الدالة تفترض أن auth.users أُنشئ مسبقاً أو تُستدعى من service role مع soft path.
  RETURN jsonb_build_object(
    'success', false,
    'message', 'أنشئ الحساب من لوحة الأدمن في التطبيق (signUp + إدراج agents) أو عبر Edge Function بصلاحية service_role'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_fund_agent(p_agent_id uuid, p_amount numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_bal numeric;
BEGIN
  SELECT role INTO v_role FROM profiles WHERE id = v_uid;
  IF v_role IS DISTINCT FROM 'admin' THEN
    RETURN jsonb_build_object('success', false, 'message', 'صلاحية أدمن فقط');
  END IF;

  INSERT INTO agent_wallets (agent_id, balance, updated_at)
  VALUES (p_agent_id, GREATEST(0, p_amount), now())
  ON CONFLICT (agent_id) DO UPDATE
    SET balance = agent_wallets.balance + p_amount,
        updated_at = now()
  RETURNING balance INTO v_bal;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (v_uid, 'admin_fund_agent', 'agent_wallet', p_agent_id::text,
          jsonb_build_object('amount', p_amount, 'balance', v_bal));

  RETURN jsonb_build_object('success', true, 'balance', v_bal);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_fund_agent TO authenticated;

-- تحسين agent_topup: حد يومي + التحقق من حالة الوكيل + مسح رمز الفني
CREATE OR REPLACE FUNCTION public.agent_topup_technician(
  p_agent_id uuid,
  p_technician_id uuid,
  p_amount numeric,
  p_confirm_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_agent agents%ROWTYPE;
  v_aw agent_wallets%ROWTYPE;
  v_daily numeric;
  v_op_id uuid;
  v_tech_code text;
  v_tech_exp timestamptz;
BEGIN
  IF v_uid IS NULL OR v_uid <> p_agent_id THEN
    RETURN jsonb_build_object('success', false, 'message', 'غير مصرح');
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('success', false, 'message', 'مبلغ غير صالح');
  END IF;

  SELECT * INTO v_agent FROM agents WHERE id = p_agent_id;
  IF NOT FOUND OR v_agent.status IS DISTINCT FROM 'active' THEN
    RETURN jsonb_build_object('success', false, 'message', 'الوكيل غير نشط');
  END IF;
  IF p_amount > COALESCE(v_agent.operation_limit, 500) THEN
    RETURN jsonb_build_object('success', false, 'message', 'تجاوز حد العملية الواحدة');
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_daily
  FROM agent_operations
  WHERE agent_id = p_agent_id
    AND status = 'completed'
    AND created_at::date = CURRENT_DATE;
  IF v_daily + p_amount > COALESCE(v_agent.daily_limit, 5000) THEN
    RETURN jsonb_build_object('success', false, 'message', 'تجاوز الحد اليومي للوكيل');
  END IF;

  IF p_confirm_code IS NOT NULL AND length(trim(p_confirm_code)) > 0 THEN
    SELECT agent_topup_code, agent_topup_code_expires
      INTO v_tech_code, v_tech_exp
    FROM profiles WHERE id = p_technician_id;
    IF v_tech_code IS NOT NULL AND v_tech_code IS DISTINCT FROM trim(p_confirm_code) THEN
      RETURN jsonb_build_object('success', false, 'message', 'رمز التأكيد غير صحيح');
    END IF;
    IF v_tech_exp IS NOT NULL AND v_tech_exp < now() THEN
      RETURN jsonb_build_object('success', false, 'message', 'انتهت صلاحية رمز التأكيد');
    END IF;
  END IF;

  SELECT * INTO v_aw FROM agent_wallets WHERE agent_id = p_agent_id FOR UPDATE;
  IF NOT FOUND OR v_aw.balance < p_amount THEN
    RETURN jsonb_build_object('success', false, 'message', 'رصيد الوكيل غير كافٍ');
  END IF;

  UPDATE agent_wallets SET balance = balance - p_amount, updated_at = now() WHERE agent_id = p_agent_id;
  INSERT INTO wallets (technician_id, balance, total_earnings, total_commission)
  VALUES (p_technician_id, p_amount, 0, 0)
  ON CONFLICT (technician_id) DO UPDATE
    SET balance = wallets.balance + p_amount, updated_at = now();

  -- مسح الرمز بعد الاستخدام
  UPDATE profiles SET agent_topup_code = null, agent_topup_code_expires = null
  WHERE id = p_technician_id;

  INSERT INTO agent_operations (agent_id, technician_id, amount, status, note, processed_at)
  VALUES (
    p_agent_id, p_technician_id, p_amount, 'completed',
    CASE WHEN p_confirm_code IS NOT NULL THEN 'رمز: ' || p_confirm_code ELSE 'شحن وكيل' END,
    now()
  ) RETURNING id INTO v_op_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (p_agent_id, 'agent_topup', 'wallet', p_technician_id::text,
          jsonb_build_object('amount', p_amount, 'op_id', v_op_id));

  RETURN jsonb_build_object('success', true, 'operation_id', v_op_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.agent_topup_technician TO authenticated;

-- ---------------------------------------------------------------------------
-- 18) حذف الحساب anonymize + حراسة البروفايل والطلب + accept_order
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS account_status text DEFAULT 'active';

-- توسيع حالات الحساب إن وُجد CHECK — يُدار يدوياً إن فشل
DO $$ BEGIN
  UPDATE profiles SET account_status = 'active' WHERE account_status IS NULL;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.anonymize_account()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'غير مسجّل');
  END IF;

  UPDATE profiles SET
    full_name = 'حساب محذوف',
    phone = null,
    location_address = null,
    location_lat = null,
    location_lng = null,
    push_token = null,
    account_status = 'deleted',
    agent_topup_code = null,
    agent_topup_code_expires = null,
    technician_status = 'offline'
  WHERE id = v_uid;

  UPDATE agents SET status = 'suspended' WHERE id = v_uid;

  -- لا نحذف ledger / invoices / orders — تبقى للمحاسبة
  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (v_uid, 'anonymize_account', 'profile', v_uid::text, jsonb_build_object('at', now()));

  RETURN jsonb_build_object('success', true);
END;
$$;
GRANT EXECUTE ON FUNCTION public.anonymize_account TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_profile_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- فرض القيم الآمنة من السيرفر
  IF NEW.role IS NULL OR NEW.role NOT IN ('customer', 'technician') THEN
    -- الوكيل والأدمن لا يُنشآن من التسجيل العام
    NEW.role := COALESCE(NEW.role, 'customer');
    IF NEW.role NOT IN ('customer', 'technician') THEN
      NEW.role := 'customer';
    END IF;
  END IF;
  IF NEW.role = 'customer' THEN
    NEW.verification_status := 'approved';
    NEW.commission_rate := null;
  ELSIF NEW.role = 'technician' THEN
    NEW.verification_status := 'pending';
    IF NEW.commission_rate IS NULL THEN
      NEW.commission_rate := 15;
    END IF;
  END IF;
  NEW.account_status := COALESCE(NEW.account_status, 'active');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_insert ON public.profiles;
CREATE TRIGGER trg_guard_profile_insert
  BEFORE INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_insert();

CREATE OR REPLACE FUNCTION public.guard_order_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
BEGIN
  SELECT role INTO v_role FROM profiles WHERE id = v_uid;

  -- الأدمن يتجاوز
  IF v_role = 'admin' THEN
    RETURN NEW;
  END IF;

  IF OLD.status IS DISTINCT FROM NEW.status THEN
    -- تسلسل مسموح للفني
    IF v_role = 'technician' AND NEW.technician_id = v_uid THEN
      IF NOT (
        (OLD.status = 'accepted' AND NEW.status = 'en_route') OR
        (OLD.status = 'en_route' AND NEW.status = 'arrived') OR
        (OLD.status = 'arrived' AND NEW.status = 'in_progress') OR
        (OLD.status = 'in_progress' AND NEW.status = 'work_done') OR
        (OLD.status = 'new' AND NEW.status = 'accepted') OR
        (OLD.status IN ('new', 'accepted') AND NEW.status = 'cancelled')
      ) THEN
        RAISE EXCEPTION 'انتقال حالة غير مسموح: % → %', OLD.status, NEW.status;
      END IF;
    ELSIF v_role = 'customer' AND NEW.customer_id = v_uid THEN
      IF NOT (
        (OLD.status IN ('new', 'accepted') AND NEW.status = 'cancelled') OR
        (OLD.status IN ('invoice_issued', 'awaiting_payment') AND NEW.status IN ('completed', 'disputed'))
      ) THEN
        -- تغييرات أخرى عبر RPC فقط
        IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
          RAISE EXCEPTION 'تغيير الحالة يتم عبر إجراءات النظام فقط';
        END IF;
      END IF;
    ELSE
      IF v_role IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'غير مصرح بتغيير حالة الطلب';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_order_update ON public.orders;
CREATE TRIGGER trg_guard_order_update
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_order_update();

CREATE OR REPLACE FUNCTION public.accept_order(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'الطلب غير موجود');
  END IF;
  IF v_order.status IS DISTINCT FROM 'new' THEN
    RETURN jsonb_build_object('success', false, 'message', 'الطلب لم يعد متاحاً');
  END IF;

  UPDATE orders SET
    technician_id = v_uid,
    status = 'accepted',
    accepted_at = now()
  WHERE id = p_order_id AND status = 'new';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'تعذر القبول');
  END IF;

  UPDATE profiles SET technician_status = 'busy' WHERE id = v_uid;
  RETURN jsonb_build_object('success', true, 'order_id', p_order_id);
END;
$$;
GRANT EXECUTE ON FUNCTION public.accept_order TO authenticated;

-- ملاحظة: سياسات RLS للخصوصية (profiles_select_scoped) تُراجع على staging حسب الجداول الحالية.
-- توصية: إخفاء phone/commission من technician_public_profiles view.

-- ---------------------------------------------------------------------------
-- 19) توثيق الهوية، إعدادات، Storage، رسوم معاينة
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.technician_identity_docs (
  technician_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  id_card_url text,
  selfie_url text,
  status text DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason text,
  submitted_at timestamptz DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);

CREATE TABLE IF NOT EXISTS public.app_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz DEFAULT now()
);

INSERT INTO public.app_settings (key, value) VALUES
  ('commission_rate', '15'),
  ('visit_fee', '15'),
  ('promo_customer_discount', '10'),
  ('warranty_days', '3'),
  ('min_technician_balance', '20'),
  ('held_balance_percent', '10')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS id_card_url text,
  ADD COLUMN IF NOT EXISTS selfie_url text,
  ADD COLUMN IF NOT EXISTS referral_code text,
  ADD COLUMN IF NOT EXISTS referred_by uuid;

-- buckets تُنشأ من لوحة Supabase Storage:
-- certificates (خاص أو عام محدود), chat, identity, disputes
-- مثال سياسات (نفّذ بعد إنشاء الـ buckets):
-- storage.objects: authenticated يمكنه upload لمساره user_id/...

CREATE OR REPLACE FUNCTION public.apply_visit_fee_on_cancel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_fee numeric;
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status IN ('arrived', 'in_progress') AND NEW.technician_id IS NOT NULL THEN
    SELECT COALESCE(value::numeric, 15) INTO v_fee FROM app_settings WHERE key = 'visit_fee';
    -- تسجيل في الدفتر لصالح الفني (إن وُجد جدول ledger)
    BEGIN
      INSERT INTO ledger_entries (technician_id, order_id, entry_type, amount, note)
      VALUES (NEW.technician_id, NEW.id, 'visit_fee', v_fee, 'رسوم معاينة بعد الوصول ثم الإلغاء');
    EXCEPTION WHEN undefined_table OR undefined_column THEN
      NULL;
    END;
    NEW.visit_fee := v_fee;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_visit_fee_on_cancel ON public.orders;
-- يُفعّل فقط إن وُجد عمود visit_fee
DO $$ BEGIN
  ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS visit_fee numeric;
  CREATE TRIGGER trg_visit_fee_on_cancel
    BEFORE UPDATE ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public.apply_visit_fee_on_cancel();
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'visit_fee trigger skipped: %', SQLERRM;
END $$;
