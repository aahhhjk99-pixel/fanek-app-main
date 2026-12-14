-- FANEK Web Push subscriptions.
-- Web Push has its own delivery marker so Expo delivery cannot suppress browser delivery.

CREATE TABLE IF NOT EXISTS public.web_push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, endpoint)
);

ALTER TABLE public.web_push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS web_push_subscriptions_select_own ON public.web_push_subscriptions;
CREATE POLICY web_push_subscriptions_select_own
  ON public.web_push_subscriptions FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS web_push_subscriptions_insert_own ON public.web_push_subscriptions;
CREATE POLICY web_push_subscriptions_insert_own
  ON public.web_push_subscriptions FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS web_push_subscriptions_update_own ON public.web_push_subscriptions;
CREATE POLICY web_push_subscriptions_update_own
  ON public.web_push_subscriptions FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS web_push_subscriptions_delete_own ON public.web_push_subscriptions;
CREATE POLICY web_push_subscriptions_delete_own
  ON public.web_push_subscriptions FOR DELETE TO authenticated
  USING (user_id = auth.uid());

CREATE INDEX IF NOT EXISTS idx_web_push_subscriptions_user_id
  ON public.web_push_subscriptions(user_id);

CREATE OR REPLACE FUNCTION public.set_web_push_subscription_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS web_push_subscriptions_updated_at ON public.web_push_subscriptions;
CREATE TRIGGER web_push_subscriptions_updated_at
  BEFORE UPDATE ON public.web_push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_web_push_subscription_updated_at();

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS web_push_sent_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_notifications_pending_web_push
  ON public.notifications(created_at DESC)
  WHERE web_push_sent_at IS NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.web_push_subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.web_push_subscriptions TO service_role;
GRANT SELECT, UPDATE ON public.notifications TO service_role;
