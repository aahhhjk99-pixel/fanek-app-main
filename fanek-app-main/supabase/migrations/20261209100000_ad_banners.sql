CREATE TABLE IF NOT EXISTS public.ad_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  image_url text NOT NULL,
  target_category text,
  target_path text,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ad_banners ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ad_banners_select_active" ON public.ad_banners;
CREATE POLICY "ad_banners_select_active" ON public.ad_banners FOR SELECT TO authenticated
  USING ((active = true AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())) OR public.current_user_is_admin());
DROP POLICY IF EXISTS "ad_banners_admin_insert" ON public.ad_banners;
CREATE POLICY "ad_banners_admin_insert" ON public.ad_banners FOR INSERT TO authenticated
  WITH CHECK (public.current_user_is_admin() AND created_by = auth.uid());
DROP POLICY IF EXISTS "ad_banners_admin_update" ON public.ad_banners;
CREATE POLICY "ad_banners_admin_update" ON public.ad_banners FOR UPDATE TO authenticated
  USING (public.current_user_is_admin()) WITH CHECK (public.current_user_is_admin());
DROP POLICY IF EXISTS "ad_banners_admin_delete" ON public.ad_banners;
CREATE POLICY "ad_banners_admin_delete" ON public.ad_banners FOR DELETE TO authenticated
  USING (public.current_user_is_admin());
CREATE INDEX IF NOT EXISTS idx_ad_banners_active_order ON public.ad_banners(active, sort_order, created_at DESC);

INSERT INTO storage.buckets (id, name, public) VALUES ('ad-banners', 'ad-banners', true)
ON CONFLICT (id) DO UPDATE SET public = true;
DROP POLICY IF EXISTS "ad_banners_storage_insert" ON storage.objects;
CREATE POLICY "ad_banners_storage_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'ad-banners' AND (storage.foldername(name))[1] = auth.uid()::text AND public.current_user_is_admin());
DROP POLICY IF EXISTS "ad_banners_storage_update" ON storage.objects;
CREATE POLICY "ad_banners_storage_update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'ad-banners' AND public.current_user_is_admin())
  WITH CHECK (bucket_id = 'ad-banners' AND public.current_user_is_admin());
DROP POLICY IF EXISTS "ad_banners_storage_delete" ON storage.objects;
CREATE POLICY "ad_banners_storage_delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'ad-banners' AND public.current_user_is_admin());
