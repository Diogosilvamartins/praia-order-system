ALTER TABLE public.tenants
  ADD COLUMN accepts_pix_infinitepay boolean NOT NULL DEFAULT false,
  ADD COLUMN accepts_card_stripe boolean NOT NULL DEFAULT false,
  ADD COLUMN accepts_cash_or_pos boolean NOT NULL DEFAULT true;

CREATE TABLE public.tenant_payment_credentials (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  infinitepay_handle text,
  infinitepay_client_id text,
  infinitepay_client_secret text,
  stripe_publishable_key text,
  stripe_secret_key text,
  stripe_webhook_secret text,
  -- What the settings screen may know about the secrets: only whether they are saved
  has_infinitepay_client_secret boolean GENERATED ALWAYS AS (COALESCE(infinitepay_client_secret, '') <> '') STORED,
  has_stripe_secret_key boolean GENERATED ALWAYS AS (COALESCE(stripe_secret_key, '') <> '') STORED,
  has_stripe_webhook_secret boolean GENERATED ALWAYS AS (COALESCE(stripe_webhook_secret, '') <> '') STORED,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tenant_payment_credentials ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER update_tenant_payment_credentials_updated_at
  BEFORE UPDATE ON public.tenant_payment_credentials
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- Establishments where the caller is the owner (not manager, not staff)
CREATE FUNCTION public.owner_tenant_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.tenant_id FROM public.tenant_members m
  WHERE m.user_id = auth.uid() AND m.role = 'owner'
$$;
REVOKE EXECUTE ON FUNCTION public.owner_tenant_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_tenant_ids() TO authenticated, service_role;

-- Secret columns are write-only for the browser; only the backend reads them
REVOKE ALL ON public.tenant_payment_credentials FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.tenant_payment_credentials TO service_role;
GRANT SELECT (tenant_id, infinitepay_handle, infinitepay_client_id, stripe_publishable_key,
              has_infinitepay_client_secret, has_stripe_secret_key, has_stripe_webhook_secret, updated_at)
  ON public.tenant_payment_credentials TO authenticated;
GRANT INSERT (tenant_id, infinitepay_handle, infinitepay_client_id, infinitepay_client_secret,
              stripe_publishable_key, stripe_secret_key, stripe_webhook_secret)
  ON public.tenant_payment_credentials TO authenticated;
GRANT UPDATE (tenant_id, infinitepay_handle, infinitepay_client_id, infinitepay_client_secret,
              stripe_publishable_key, stripe_secret_key, stripe_webhook_secret)
  ON public.tenant_payment_credentials TO authenticated;

CREATE POLICY "Owner reads payment credentials" ON public.tenant_payment_credentials FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.owner_tenant_ids()));
CREATE POLICY "Owner inserts payment credentials" ON public.tenant_payment_credentials FOR INSERT TO authenticated
  WITH CHECK (tenant_id IN (SELECT public.owner_tenant_ids()));
CREATE POLICY "Owner updates payment credentials" ON public.tenant_payment_credentials FOR UPDATE TO authenticated
  USING (tenant_id IN (SELECT public.owner_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.owner_tenant_ids()));

-- Carry over what was already configured
INSERT INTO public.tenant_payment_credentials (tenant_id, infinitepay_handle, stripe_webhook_secret)
SELECT s.tenant_id,
  NULLIF(btrim(max(s.value) FILTER (WHERE s.key = 'infinitepay_handle')), ''),
  NULLIF(btrim(max(s.value) FILTER (WHERE s.key = 'stripe_webhook_secret')), '')
FROM public.app_settings s
WHERE s.key IN ('infinitepay_handle', 'stripe_webhook_secret')
GROUP BY s.tenant_id;

UPDATE public.tenants t SET accepts_pix_infinitepay = true
FROM public.tenant_payment_credentials c
WHERE c.tenant_id = t.id AND c.infinitepay_handle IS NOT NULL;

-- Which payment buttons to show; safe for customers (no credentials)
CREATE FUNCTION public.get_tenant_payment_methods(_tenant_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'accepts_pix_infinitepay', t.accepts_pix_infinitepay,
    'accepts_card_stripe', t.accepts_card_stripe,
    'accepts_cash_or_pos', t.accepts_cash_or_pos)
  FROM public.tenants t WHERE t.id = _tenant_id
$$;
GRANT EXECUTE ON FUNCTION public.get_tenant_payment_methods(uuid) TO anon, authenticated, service_role;

-- Owner turns each method on or off; null keeps the current value
CREATE FUNCTION public.set_tenant_payment_methods(_tenant_id uuid, _pix boolean DEFAULT NULL, _card boolean DEFAULT NULL, _cash boolean DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _c public.tenant_payment_credentials;
BEGIN
  IF _tenant_id IS NULL OR _tenant_id NOT IN (SELECT public.owner_tenant_ids()) THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  SELECT * INTO _c FROM public.tenant_payment_credentials WHERE tenant_id = _tenant_id;
  IF _pix AND COALESCE(btrim(_c.infinitepay_handle), '') = '' THEN RAISE EXCEPTION 'pix_not_configured'; END IF;
  IF _card AND NOT (COALESCE(_c.has_stripe_secret_key, false) AND COALESCE(_c.has_stripe_webhook_secret, false)) THEN
    RAISE EXCEPTION 'card_not_configured';
  END IF;
  UPDATE public.tenants SET
    accepts_pix_infinitepay = COALESCE(_pix, accepts_pix_infinitepay),
    accepts_card_stripe = COALESCE(_card, accepts_card_stripe),
    accepts_cash_or_pos = COALESCE(_cash, accepts_cash_or_pos)
  WHERE id = _tenant_id;
  RETURN public.get_tenant_payment_methods(_tenant_id);
END $$;
REVOKE EXECUTE ON FUNCTION public.set_tenant_payment_methods(uuid, boolean, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_tenant_payment_methods(uuid, boolean, boolean, boolean) TO authenticated, service_role;