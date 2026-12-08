-- Offer management: create the missing offers table additively, then add explicit discount type and admin image storage.
CREATE TABLE IF NOT EXISTS public.offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  target_type text NOT NULL CHECK (target_type IN ('customers', 'technicians')),
  discount_amount numeric NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  active boolean NOT NULL DEFAULT true,
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "offers_select_authenticated" ON public.offers;
CREATE POLICY "offers_select_authenticated" ON public.offers FOR SELECT TO authenticated
  USING ((active = true AND (ends_at IS NULL OR ends_at > now())) OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'));
DROP POLICY IF EXISTS "offers_insert_admin" ON public.offers;
CREATE POLICY "offers_insert_admin" ON public.offers FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin') AND created_by = auth.uid());
DROP POLICY IF EXISTS "offers_update_admin" ON public.offers;
CREATE POLICY "offers_update_admin" ON public.offers FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')) WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'));
DROP POLICY IF EXISTS "offers_delete_admin" ON public.offers;
CREATE POLICY "offers_delete_admin" ON public.offers FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'));
CREATE INDEX IF NOT EXISTS idx_offers_target_active ON public.offers(target_type, active, starts_at);

ALTER TABLE public.offers
  ADD COLUMN IF NOT EXISTS discount_type text NOT NULL DEFAULT 'fixed'
  CHECK (discount_type IN ('percent', 'fixed'));

INSERT INTO storage.buckets (id, name, public)
VALUES ('offers', 'offers', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "offers_storage_admin_insert" ON storage.objects;
CREATE POLICY "offers_storage_admin_insert" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'offers' AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'));

DROP POLICY IF EXISTS "offers_storage_admin_update" ON storage.objects;
CREATE POLICY "offers_storage_admin_update" ON storage.objects
FOR UPDATE TO authenticated
USING (bucket_id = 'offers' AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'))
WITH CHECK (bucket_id = 'offers' AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'));

DROP POLICY IF EXISTS "offers_storage_admin_delete" ON storage.objects;
CREATE POLICY "offers_storage_admin_delete" ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'offers' AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'));

DROP POLICY IF EXISTS "offers_storage_public_read" ON storage.objects;
CREATE POLICY "offers_storage_public_read" ON storage.objects
FOR SELECT TO public
USING (bucket_id = 'offers');
