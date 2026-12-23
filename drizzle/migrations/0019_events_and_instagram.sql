CREATE TABLE public.establishment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  event_date timestamptz,
  image_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX establishment_events_tenant_idx ON public.establishment_events (tenant_id, is_active, event_date);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.establishment_events TO authenticated;
GRANT ALL ON public.establishment_events TO service_role;
ALTER TABLE public.establishment_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant isolation" ON public.establishment_events AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.get_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.get_user_tenant_ids()));
CREATE POLICY "Members read events" ON public.establishment_events FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.get_user_tenant_ids()));
CREATE POLICY "Owner or manager inserts events" ON public.establishment_events FOR INSERT TO authenticated
  WITH CHECK (tenant_id IN (SELECT public.admin_tenant_ids()));
CREATE POLICY "Owner or manager updates events" ON public.establishment_events FOR UPDATE TO authenticated
  USING (tenant_id IN (SELECT public.admin_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.admin_tenant_ids()));
CREATE POLICY "Owner or manager deletes events" ON public.establishment_events FOR DELETE TO authenticated
  USING (tenant_id IN (SELECT public.admin_tenant_ids()));

-- Customers have no direct access: active events that have not passed, for an active establishment
CREATE FUNCTION public.get_public_events(_tenant_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', e.id, 'title', e.title, 'description', e.description,
      'event_date', e.event_date, 'image_url', e.image_url)
    ORDER BY e.event_date NULLS LAST, e.created_at), '[]'::jsonb)
  FROM public.establishment_events e
  JOIN public.tenants t ON t.id = e.tenant_id AND t.is_active
  WHERE e.tenant_id = _tenant_id AND e.is_active
    AND (e.event_date IS NULL
      OR e.event_date >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'))
$$;
GRANT EXECUTE ON FUNCTION public.get_public_events(uuid) TO anon, authenticated, service_role;

CREATE TABLE public.instagram_integrations (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  instagram_business_account_id text CHECK (instagram_business_account_id ~ '^[0-9]{5,30}$'),
  access_token text CHECK (char_length(access_token) <= 1000),
  -- The settings screen only learns whether a token is saved
  has_access_token boolean GENERATED ALWAYS AS (COALESCE(access_token, '') <> '') STORED,
  auto_post_enabled boolean NOT NULL DEFAULT false,
  preferred_post_time time NOT NULL DEFAULT '18:00',
  last_auto_post_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER update_instagram_integrations_updated_at
  BEFORE UPDATE ON public.instagram_integrations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- The token is write-only for the browser; only the backend reads it
REVOKE ALL ON public.instagram_integrations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.instagram_integrations TO service_role;
GRANT SELECT (tenant_id, instagram_business_account_id, has_access_token, auto_post_enabled, preferred_post_time, updated_at)
  ON public.instagram_integrations TO authenticated;
GRANT INSERT (tenant_id, instagram_business_account_id, access_token, auto_post_enabled, preferred_post_time)
  ON public.instagram_integrations TO authenticated;
GRANT UPDATE (tenant_id, instagram_business_account_id, access_token, auto_post_enabled, preferred_post_time)
  ON public.instagram_integrations TO authenticated;
GRANT DELETE ON public.instagram_integrations TO authenticated;
ALTER TABLE public.instagram_integrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant isolation" ON public.instagram_integrations AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.get_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.get_user_tenant_ids()));
CREATE POLICY "Owner or manager reads instagram" ON public.instagram_integrations FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.admin_tenant_ids()));
CREATE POLICY "Owner or manager inserts instagram" ON public.instagram_integrations FOR INSERT TO authenticated
  WITH CHECK (tenant_id IN (SELECT public.admin_tenant_ids()));
CREATE POLICY "Owner or manager updates instagram" ON public.instagram_integrations FOR UPDATE TO authenticated
  USING (tenant_id IN (SELECT public.admin_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.admin_tenant_ids()));
CREATE POLICY "Owner or manager deletes instagram" ON public.instagram_integrations FOR DELETE TO authenticated
  USING (tenant_id IN (SELECT public.admin_tenant_ids()));