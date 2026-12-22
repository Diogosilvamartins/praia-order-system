-- 1. Tenants
CREATE TABLE public.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  asaas_customer_id text,
  asaas_subscription_id text,
  subscription_status text NOT NULL DEFAULT 'trial' CHECK (subscription_status IN ('trial','active','overdue','canceled')),
  plan_tier text,
  trial_ends_at timestamptz,
  asaas_wallet_id text,
  asaas_account_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenants TO authenticated;
GRANT ALL ON public.tenants TO service_role;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER update_tenants_updated_at BEFORE UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

INSERT INTO public.tenants (id, name, subscription_status)
VALUES ('38046034-28f1-43e4-b59e-e56d1573aece',
        COALESCE((SELECT NULLIF(btrim(value), '') FROM public.app_settings WHERE key = 'store_name' LIMIT 1), 'BeachServe'),
        'active');

-- 2. Members
CREATE TABLE public.tenant_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id)
);
CREATE INDEX tenant_members_user_tenant_idx ON public.tenant_members (user_id, tenant_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_members TO authenticated;
GRANT ALL ON public.tenant_members TO service_role;
ALTER TABLE public.tenant_members ENABLE ROW LEVEL SECURITY;

INSERT INTO public.tenant_members (tenant_id, user_id)
SELECT DISTINCT '38046034-28f1-43e4-b59e-e56d1573aece'::uuid, ur.user_id
FROM public.user_roles ur
JOIN public.profiles p ON p.id = ur.user_id;

-- 3. Helper: tenants the signed-in user belongs to (developer sees all)
CREATE OR REPLACE FUNCTION public.user_tenant_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.id FROM public.tenants t
  WHERE EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role = 'owner')
  UNION
  SELECT m.tenant_id FROM public.tenant_members m WHERE m.user_id = auth.uid()
$$;
REVOKE EXECUTE ON FUNCTION public.user_tenant_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.user_tenant_ids() TO authenticated, service_role;

-- New staff accounts join the first tenant until the app assigns one explicitly
CREATE OR REPLACE FUNCTION public.add_default_tenant_member()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tenant_members WHERE user_id = NEW.user_id)
     AND EXISTS (SELECT 1 FROM public.profiles WHERE id = NEW.user_id) THEN
    INSERT INTO public.tenant_members (tenant_id, user_id)
    VALUES ('38046034-28f1-43e4-b59e-e56d1573aece', NEW.user_id)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.add_default_tenant_member() FROM public, anon, authenticated;
CREATE TRIGGER trg_add_default_tenant_member AFTER INSERT ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.add_default_tenant_member();

-- 4. Policies for tenants and members
CREATE POLICY "Members read their tenant" ON public.tenants
  FOR SELECT TO authenticated USING (id IN (SELECT public.user_tenant_ids()));
CREATE POLICY "Developer creates tenants" ON public.tenants
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'owner')));
CREATE POLICY "Developer updates tenants" ON public.tenants
  FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'owner')))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'owner')));
CREATE POLICY "Developer deletes tenants" ON public.tenants
  FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'owner')));

CREATE POLICY "Members read tenant members" ON public.tenant_members
  FOR SELECT TO authenticated USING (tenant_id IN (SELECT public.user_tenant_ids()));
CREATE POLICY "Admins add tenant members" ON public.tenant_members
  FOR INSERT TO authenticated WITH CHECK (
    (SELECT public.has_role((SELECT auth.uid()), 'owner'))
    OR ((SELECT public.has_role((SELECT auth.uid()), 'admin')) AND tenant_id IN (SELECT public.user_tenant_ids()))
  );
CREATE POLICY "Admins remove tenant members" ON public.tenant_members
  FOR DELETE TO authenticated USING (
    (SELECT public.has_role((SELECT auth.uid()), 'owner'))
    OR ((SELECT public.has_role((SELECT auth.uid()), 'admin')) AND tenant_id IN (SELECT public.user_tenant_ids()))
  );

-- 5. Payments (Asaas)
CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  amount numeric NOT NULL,
  asaas_payment_id text UNIQUE,
  billing_type text NOT NULL CHECK (billing_type IN ('PIX','CREDIT_CARD','CASH')),
  payment_status text NOT NULL DEFAULT 'pending',
  pix_qr_code text,
  pix_copy_paste text,
  net_value numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_tenant_created_idx ON public.payments (tenant_id, created_at DESC);
CREATE INDEX payments_order_id_idx ON public.payments (order_id);
GRANT SELECT ON public.payments TO authenticated;
GRANT ALL ON public.payments TO service_role;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read tenant payments" ON public.payments
  FOR SELECT TO authenticated USING (tenant_id IN (SELECT public.user_tenant_ids()));
CREATE TRIGGER update_payments_updated_at BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- 6. Webhook idempotency (server only)
CREATE TABLE public.asaas_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id text UNIQUE NOT NULL,
  event_type text NOT NULL,
  payload jsonb,
  processed_at timestamptz DEFAULT now()
);
GRANT ALL ON public.asaas_webhook_events TO service_role;
ALTER TABLE public.asaas_webhook_events ENABLE ROW LEVEL SECURITY;

-- 7. tenant_id on business tables (existing rows and old app code fall into the first tenant)
ALTER TABLE public.menu_items          ADD COLUMN tenant_id uuid NOT NULL DEFAULT '38046034-28f1-43e4-b59e-e56d1573aece' REFERENCES public.tenants(id);
ALTER TABLE public.tables              ADD COLUMN tenant_id uuid NOT NULL DEFAULT '38046034-28f1-43e4-b59e-e56d1573aece' REFERENCES public.tenants(id);
ALTER TABLE public.table_guests        ADD COLUMN tenant_id uuid NOT NULL DEFAULT '38046034-28f1-43e4-b59e-e56d1573aece' REFERENCES public.tenants(id);
ALTER TABLE public.orders              ADD COLUMN tenant_id uuid NOT NULL DEFAULT '38046034-28f1-43e4-b59e-e56d1573aece' REFERENCES public.tenants(id);
ALTER TABLE public.order_items         ADD COLUMN tenant_id uuid NOT NULL DEFAULT '38046034-28f1-43e4-b59e-e56d1573aece' REFERENCES public.tenants(id);
ALTER TABLE public.order_item_splits   ADD COLUMN tenant_id uuid NOT NULL DEFAULT '38046034-28f1-43e4-b59e-e56d1573aece' REFERENCES public.tenants(id);
ALTER TABLE public.waiter_calls        ADD COLUMN tenant_id uuid NOT NULL DEFAULT '38046034-28f1-43e4-b59e-e56d1573aece' REFERENCES public.tenants(id);
ALTER TABLE public.ingredients         ADD COLUMN tenant_id uuid NOT NULL DEFAULT '38046034-28f1-43e4-b59e-e56d1573aece' REFERENCES public.tenants(id);
ALTER TABLE public.recipe_items        ADD COLUMN tenant_id uuid NOT NULL DEFAULT '38046034-28f1-43e4-b59e-e56d1573aece' REFERENCES public.tenants(id);
ALTER TABLE public.cash_sessions       ADD COLUMN tenant_id uuid NOT NULL DEFAULT '38046034-28f1-43e4-b59e-e56d1573aece' REFERENCES public.tenants(id);
ALTER TABLE public.cash_movements      ADD COLUMN tenant_id uuid NOT NULL DEFAULT '38046034-28f1-43e4-b59e-e56d1573aece' REFERENCES public.tenants(id);
ALTER TABLE public.infinitepay_payments ADD COLUMN tenant_id uuid NOT NULL DEFAULT '38046034-28f1-43e4-b59e-e56d1573aece' REFERENCES public.tenants(id);

CREATE INDEX menu_items_tenant_category_idx        ON public.menu_items (tenant_id, category);
CREATE INDEX tables_tenant_name_idx                ON public.tables (tenant_id, name);
CREATE INDEX table_guests_tenant_table_idx         ON public.table_guests (tenant_id, table_id);
CREATE INDEX orders_tenant_created_idx             ON public.orders (tenant_id, created_at DESC);
CREATE INDEX order_items_tenant_order_idx          ON public.order_items (tenant_id, order_id);
CREATE INDEX order_item_splits_tenant_item_idx     ON public.order_item_splits (tenant_id, order_item_id);
CREATE INDEX waiter_calls_tenant_status_idx        ON public.waiter_calls (tenant_id, status);
CREATE INDEX ingredients_tenant_name_idx           ON public.ingredients (tenant_id, name);
CREATE INDEX recipe_items_tenant_menu_item_idx     ON public.recipe_items (tenant_id, menu_item_id);
CREATE INDEX cash_sessions_tenant_opened_idx       ON public.cash_sessions (tenant_id, opened_at DESC);
CREATE INDEX cash_movements_tenant_session_idx     ON public.cash_movements (tenant_id, session_id);
CREATE INDEX infinitepay_payments_tenant_idx       ON public.infinitepay_payments (tenant_id, created_at DESC);

-- 8. Tenant isolation for signed-in users, on top of the existing rules
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['menu_items','tables','table_guests','orders','order_items','order_item_splits',
                           'waiter_calls','ingredients','recipe_items','cash_sessions','cash_movements']
  LOOP
    EXECUTE format(
      'CREATE POLICY "Tenant isolation" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated
         USING (tenant_id IN (SELECT public.user_tenant_ids()))
         WITH CHECK (tenant_id IN (SELECT public.user_tenant_ids()))', t);
  END LOOP;
END $$;