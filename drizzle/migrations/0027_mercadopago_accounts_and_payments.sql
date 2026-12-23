CREATE TABLE public.mercadopago_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  mp_user_id text,
  access_token text,
  refresh_token text,
  public_key text,
  token_expires_at timestamptz,
  is_connected boolean NOT NULL DEFAULT false,
  online_enabled boolean NOT NULL DEFAULT false,
  environment text NOT NULL DEFAULT 'production' CHECK (environment IN ('sandbox', 'production')),
  connected_via text CHECK (connected_via IN ('oauth', 'manual')),
  oauth_state uuid,
  oauth_state_expires_at timestamptz,
  oauth_return_origin text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mercadopago_accounts_oauth_state_idx ON public.mercadopago_accounts (oauth_state);

-- The browser never reads tokens: column-level SELECT only, writes go through edge functions
REVOKE ALL ON public.mercadopago_accounts FROM anon, authenticated;
GRANT SELECT (id, tenant_id, mp_user_id, public_key, is_connected, online_enabled, environment, connected_via, updated_at)
  ON public.mercadopago_accounts TO authenticated;
GRANT ALL ON public.mercadopago_accounts TO service_role;
ALTER TABLE public.mercadopago_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owner reads own Mercado Pago account" ON public.mercadopago_accounts FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.owner_tenant_ids()));
CREATE POLICY "Tenant isolation" ON public.mercadopago_accounts AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.get_user_tenant_ids())) WITH CHECK (tenant_id IN (SELECT public.get_user_tenant_ids()));

CREATE TRIGGER mercadopago_accounts_updated_at BEFORE UPDATE ON public.mercadopago_accounts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- What the public menu may know: whether online payment is on, and the public key
CREATE FUNCTION public.get_tenant_mercadopago(_tenant_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT jsonb_build_object('enabled', a.is_connected AND a.online_enabled, 'public_key', a.public_key)
    FROM public.mercadopago_accounts a WHERE a.tenant_id = _tenant_id
  ), jsonb_build_object('enabled', false, 'public_key', NULL))
$$;
GRANT EXECUTE ON FUNCTION public.get_tenant_mercadopago(uuid) TO anon, authenticated, service_role;

-- One row per charge; its id is the external_reference sent to Mercado Pago
CREATE TABLE public.mercadopago_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('order', 'subscription')),
  kind text NOT NULL,
  method text NOT NULL CHECK (method IN ('pix', 'card')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'refunded')),
  mp_payment_id text,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mercadopago_payments_tenant_idx ON public.mercadopago_payments (tenant_id, created_at DESC);
CREATE INDEX mercadopago_payments_order_idx ON public.mercadopago_payments (order_id);
REVOKE ALL ON public.mercadopago_payments FROM anon, authenticated;
GRANT ALL ON public.mercadopago_payments TO service_role;
ALTER TABLE public.mercadopago_payments ENABLE ROW LEVEL SECURITY;

GRANT EXECUTE ON FUNCTION public._place_order(uuid, text, jsonb, uuid, uuid) TO service_role;