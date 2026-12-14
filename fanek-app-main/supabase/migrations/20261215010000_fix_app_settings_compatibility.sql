-- FANEK: Make app_settings compatible with financial and dispatch settings.
-- The original table stores support settings in one row; later migrations use
-- a key/value settings store. Keep the original columns and add the missing
-- nullable columns so both schemas can coexist safely.

ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS key text,
  ADD COLUMN IF NOT EXISTS value jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS app_settings_key_unique
  ON public.app_settings (key);

INSERT INTO public.app_settings (key, value)
VALUES
  ('visit_fee', '15'::jsonb),
  ('fanek_hold_percent', '10'::jsonb),
  ('fanek_hold_days', '3'::jsonb),
  ('min_wallet_to_accept', '5'::jsonb)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.app_settings (key, value)
VALUES
  ('guarantee', '{"enabled":true,"hold_percent":2,"duration_days":7,"max_compensation_fixed":0,"max_compensation_percent":100}'::jsonb),
  ('inspection_fees', '{"enabled":true,"default_amount":20,"commission_rate":0,"commission_enabled":false}'::jsonb),
  ('agent_recharge', '{"enabled":true,"daily_limit":1000,"operation_limit":500}'::jsonb),
  ('technician_levels', '{"enabled":true,"demotion_grace_days":7,"evaluation_window_days":30}'::jsonb)
ON CONFLICT (key) DO NOTHING;
