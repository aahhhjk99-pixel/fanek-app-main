-- Allow customers and technicians to read broadcast notifications without exposing other users' rows.
DROP POLICY IF EXISTS notifications_select_admin ON public.notifications;
CREATE POLICY notifications_select_admin ON public.notifications
  FOR SELECT TO authenticated
  USING (
    public.current_user_is_admin()
    OR recipient_id = auth.uid()
    OR (
      recipient_id IS NULL
      AND (
        (target_type = 'customers' AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'customer'))
        OR (target_type = 'technicians' AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'technician'))
        OR target_type = 'all'
      )
    )
  );
