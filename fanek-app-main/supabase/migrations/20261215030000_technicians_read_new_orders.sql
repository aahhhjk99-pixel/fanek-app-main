
-- Allow approved available technicians to read unassigned new orders (for home list + notification open)
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS orders_technicians_select_new ON public.orders;
CREATE POLICY orders_technicians_select_new ON public.orders
FOR SELECT TO authenticated
USING (
  status = 'new'
  AND technician_id IS NULL
  AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'technician'
      AND p.verification_status = 'approved'
      AND p.account_status = 'active'
  )
);

-- Ensure notification data includes orderId (trigger already should)
NOTIFY pgrst, 'reload schema';
