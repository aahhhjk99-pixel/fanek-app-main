-- FANEK: durable technician order notifications.
-- REVIEW ONLY: do not apply to production automatically.
-- The database webhook described below must call the send-push-notification Edge Function.

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS push_sent_at timestamptz;
ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS data jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_pending_push
  ON notifications (recipient_id, created_at DESC)
  WHERE recipient_id IS NOT NULL AND push_sent_at IS NULL;

CREATE OR REPLACE FUNCTION public.create_technician_order_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.technician_id IS NOT NULL
     AND NEW.status IN ('new', 'accepted') THEN
    INSERT INTO public.notifications (
      title,
      body,
      target_type,
      recipient_id,
      created_by,
      data
    ) VALUES (
      'طلب خدمة جديد',
      'لديك طلب خدمة جديد بالقرب منك. افتح التطبيق لمراجعته.',
      'technicians',
      NEW.technician_id,
      NULL,
      jsonb_build_object('type', 'new_order', 'orderId', NEW.id)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_create_technician_notification ON public.orders;
CREATE TRIGGER orders_create_technician_notification
AFTER INSERT ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.create_technician_order_notification();

-- Configure a Supabase Database Webhook manually after reviewing this SQL:
-- table: public.notifications, event: INSERT, endpoint:
-- https://<project-ref>.supabase.co/functions/v1/send-push-notification
-- Add the function's required secrets in Supabase Edge Function settings:
-- SUPABASE_SERVICE_ROLE_KEY (never ship this value in the app).
