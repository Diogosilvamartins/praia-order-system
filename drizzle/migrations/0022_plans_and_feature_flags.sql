CREATE TABLE public.plans (
  id text PRIMARY KEY CHECK (id IN ('essencial', 'profissional', 'completo')),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_cents integer NOT NULL CHECK (price_cents > 0),
  has_ai boolean NOT NULL DEFAULT false,
  has_instagram boolean NOT NULL DEFAULT false,
  has_stock boolean NOT NULL DEFAULT false,
  ai_monthly_limit integer NOT NULL DEFAULT 0 CHECK (ai_monthly_limit >= 0),
  sort_order integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.plans TO anon, authenticated;
GRANT UPDATE (price_cents) ON public.plans TO authenticated;
GRANT ALL ON public.plans TO service_role;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read plans" ON public.plans FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Developer updates plan prices" ON public.plans FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'owner')))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'owner')));
CREATE TRIGGER plans_updated_at BEFORE UPDATE ON public.plans FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

INSERT INTO public.plans (id, name, description, price_cents, has_ai, has_instagram, has_stock, ai_monthly_limit, sort_order) VALUES
  ('essencial', 'Essencial', 'Para barracas pequenas e quiosques', 9990, false, false, false, 0, 1),
  ('profissional', 'Profissional', 'Para barracas médias', 19990, true, true, false, 30, 2),
  ('completo', 'Completo / Beach Club', 'Para barracas grandes e beach clubs', 34990, true, true, true, 150, 3);

-- Existing establishments keep everything they already use
UPDATE public.tenants SET plan_tier = 'completo' WHERE plan_tier IS NULL OR plan_tier NOT IN ('essencial', 'profissional', 'completo');
ALTER TABLE public.tenants ADD CONSTRAINT tenants_plan_tier_fkey FOREIGN KEY (plan_tier) REFERENCES public.plans(id);
CREATE INDEX tenants_plan_tier_idx ON public.tenants (plan_tier);
COMMENT ON COLUMN public.tenants.plan_tier IS 'Plan the establishment pays for; NULL = free trial, which uses the complete plan';

-- Does the establishment plan include a feature? (ai | instagram | stock)
CREATE OR REPLACE FUNCTION public.tenant_has_feature(_tenant_id uuid, _feature text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT CASE _feature WHEN 'ai' THEN p.has_ai WHEN 'instagram' THEN p.has_instagram WHEN 'stock' THEN p.has_stock ELSE false END
    FROM public.tenants t JOIN public.plans p ON p.id = COALESCE(t.plan_tier, 'completo')
    WHERE t.id = _tenant_id
  ), false)
$$;
REVOKE EXECUTE ON FUNCTION public.tenant_has_feature(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.tenant_has_feature(uuid, text) TO authenticated, service_role;

-- The caller's establishments whose plan includes a feature (for policies: runs once per query)
CREATE OR REPLACE FUNCTION public.feature_tenant_ids(_feature text)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id FROM public.tenants t JOIN public.plans p ON p.id = COALESCE(t.plan_tier, 'completo')
  WHERE t.id IN (SELECT public.get_user_tenant_ids())
    AND CASE _feature WHEN 'ai' THEN p.has_ai WHEN 'instagram' THEN p.has_instagram WHEN 'stock' THEN p.has_stock ELSE false END
$$;
REVOKE EXECUTE ON FUNCTION public.feature_tenant_ids(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.feature_tenant_ids(text) TO authenticated, service_role;

CREATE POLICY "Plan includes stock" ON public.ingredients AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.feature_tenant_ids('stock'))) WITH CHECK (tenant_id IN (SELECT public.feature_tenant_ids('stock')));
CREATE POLICY "Plan includes stock" ON public.product_ingredients AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.feature_tenant_ids('stock'))) WITH CHECK (tenant_id IN (SELECT public.feature_tenant_ids('stock')));
CREATE POLICY "Plan includes stock" ON public.product_pricing AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.feature_tenant_ids('stock'))) WITH CHECK (tenant_id IN (SELECT public.feature_tenant_ids('stock')));
CREATE POLICY "Plan includes stock" ON public.stock_movements AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.feature_tenant_ids('stock'))) WITH CHECK (tenant_id IN (SELECT public.feature_tenant_ids('stock')));
CREATE POLICY "Plan includes stock" ON public.order_item_costs AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.feature_tenant_ids('stock'))) WITH CHECK (tenant_id IN (SELECT public.feature_tenant_ids('stock')));
CREATE POLICY "Plan includes instagram" ON public.instagram_integrations AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.feature_tenant_ids('instagram'))) WITH CHECK (tenant_id IN (SELECT public.feature_tenant_ids('instagram')));

-- AI usage, counted per establishment and month
CREATE TABLE public.ai_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  kind text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_usage_tenant_created_idx ON public.ai_usage (tenant_id, created_at DESC);
GRANT SELECT ON public.ai_usage TO authenticated;
GRANT ALL ON public.ai_usage TO service_role;
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner or manager reads ai usage" ON public.ai_usage FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.admin_tenant_ids()));
CREATE POLICY "Tenant isolation" ON public.ai_usage AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.get_user_tenant_ids())) WITH CHECK (tenant_id IN (SELECT public.get_user_tenant_ids()));

CREATE OR REPLACE FUNCTION public.ai_month_start() RETURNS timestamptz LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'
$$;

-- Server only: takes one AI use from the month's allowance
CREATE OR REPLACE FUNCTION public.consume_ai_use(_tenant_id uuid, _user_id uuid, _kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _limit integer; _has boolean; _used integer; _id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ai_usage:' || _tenant_id::text));
  SELECT p.has_ai, p.ai_monthly_limit INTO _has, _limit
  FROM public.tenants t JOIN public.plans p ON p.id = COALESCE(t.plan_tier, 'completo') WHERE t.id = _tenant_id;
  IF NOT COALESCE(_has, false) THEN RETURN jsonb_build_object('allowed', false, 'reason', 'plan', 'used', 0, 'limit', 0); END IF;
  SELECT count(*) INTO _used FROM public.ai_usage WHERE tenant_id = _tenant_id AND created_at >= public.ai_month_start();
  IF _used >= _limit THEN RETURN jsonb_build_object('allowed', false, 'reason', 'limit', 'used', _used, 'limit', _limit); END IF;
  INSERT INTO public.ai_usage (tenant_id, kind, created_by) VALUES (_tenant_id, left(_kind, 50), _user_id) RETURNING id INTO _id;
  RETURN jsonb_build_object('allowed', true, 'id', _id, 'used', _used + 1, 'limit', _limit);
END $$;
REVOKE EXECUTE ON FUNCTION public.consume_ai_use(uuid, uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_use(uuid, uuid, text) TO service_role;

-- Owner/manager: AI uses this month and the plan's allowance
CREATE OR REPLACE FUNCTION public.get_ai_usage(_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _tenant_id IS NULL OR _tenant_id NOT IN (SELECT public.admin_tenant_ids()) THEN RAISE EXCEPTION 'not_allowed'; END IF;
  RETURN jsonb_build_object(
    'used', (SELECT count(*) FROM public.ai_usage WHERE tenant_id = _tenant_id AND created_at >= public.ai_month_start()),
    'limit', (SELECT p.ai_monthly_limit FROM public.tenants t JOIN public.plans p ON p.id = COALESCE(t.plan_tier, 'completo') WHERE t.id = _tenant_id));
END $$;
REVOKE EXECUTE ON FUNCTION public.get_ai_usage(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_ai_usage(uuid) TO authenticated, service_role;

-- Stock / costing functions only run on a plan that includes them
CREATE OR REPLACE FUNCTION public.get_profitability_report(_tenant_id uuid, _from timestamp with time zone, _to timestamp with time zone)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF _tenant_id IS NULL OR _tenant_id NOT IN (SELECT public.admin_tenant_ids()) THEN RAISE EXCEPTION 'not_allowed'; END IF;
  IF NOT public.tenant_has_feature(_tenant_id, 'stock') THEN RAISE EXCEPTION 'plan_required'; END IF;
  IF _from IS NULL OR _to IS NULL OR _to < _from THEN RAISE EXCEPTION 'invalid_period'; END IF;
  RETURN (
    SELECT COALESCE(jsonb_agg(to_jsonb(r)), '[]'::jsonb) FROM (
      SELECT m.id AS product_id, m.name,
        sum(oi.quantity)::numeric AS quantity,
        sum(oi.quantity * oi.unit_price) AS revenue,
        sum(oi.quantity * COALESCE(c.unit_cost, pp.cost_price, 0)) AS cost,
        pp.target_cmv_percent,
        (sum(COALESCE(c.unit_cost, pp.cost_price, 0)) > 0) AS has_cost
      FROM public.orders o
      JOIN public.order_items oi ON oi.order_id = o.id
      JOIN public.menu_items m ON m.id = oi.menu_item_id
      LEFT JOIN public.order_item_costs c ON c.order_item_id = oi.id
      LEFT JOIN public.product_pricing pp ON pp.product_id = m.id
      WHERE o.tenant_id = _tenant_id AND o.status <> 'cancelado' AND o.created_at >= _from AND o.created_at <= _to
      GROUP BY m.id, m.name, pp.target_cmv_percent
    ) r
  );
END $function$;

CREATE OR REPLACE FUNCTION public.register_stock_entry(_ingredient_id uuid, _quantity numeric, _unit_cost numeric DEFAULT NULL::numeric, _reason text DEFAULT NULL::text)
 RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _tenant uuid;
BEGIN
  SELECT i.tenant_id INTO _tenant FROM public.ingredients i WHERE i.id = _ingredient_id;
  IF _tenant IS NULL OR _tenant NOT IN (SELECT public.admin_tenant_ids()) THEN RAISE EXCEPTION 'not_allowed'; END IF;
  IF NOT public.tenant_has_feature(_tenant, 'stock') THEN RAISE EXCEPTION 'plan_required'; END IF;
  IF _quantity IS NULL OR _quantity <= 0 OR _quantity > 1000000 THEN RAISE EXCEPTION 'invalid_quantity'; END IF;
  IF _unit_cost IS NOT NULL AND (_unit_cost < 0 OR _unit_cost > 1000000) THEN RAISE EXCEPTION 'invalid_unit_cost'; END IF;
  INSERT INTO public.stock_movements (tenant_id, ingredient_id, type, quantity, reason)
  VALUES (_tenant, _ingredient_id, 'in', _quantity, COALESCE(NULLIF(left(btrim(_reason), 200), ''), 'Entrada de estoque / compra'));
  IF _unit_cost IS NOT NULL THEN
    UPDATE public.ingredients SET cost_per_unit = _unit_cost WHERE id = _ingredient_id;
  END IF;
  RETURN (SELECT stock_quantity FROM public.ingredients WHERE id = _ingredient_id);
END $function$;

CREATE OR REPLACE FUNCTION public.save_product_recipe(_product_id uuid, _items jsonb, _target_cmv_percent numeric DEFAULT NULL::numeric)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _tenant uuid;
BEGIN
  SELECT m.tenant_id INTO _tenant FROM public.menu_items m WHERE m.id = _product_id;
  IF _tenant IS NULL OR _tenant NOT IN (SELECT public.admin_tenant_ids()) THEN RAISE EXCEPTION 'not_allowed'; END IF;
  IF NOT public.tenant_has_feature(_tenant, 'stock') THEN RAISE EXCEPTION 'plan_required'; END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) > 100 THEN RAISE EXCEPTION 'invalid_items'; END IF;
  IF _target_cmv_percent IS NOT NULL AND (_target_cmv_percent <= 0 OR _target_cmv_percent > 100) THEN RAISE EXCEPTION 'invalid_target_cmv'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(_items) e
    WHERE NULLIF(e ->> 'ingredient_id', '') IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.ingredients i WHERE i.id = (e ->> 'ingredient_id')::uuid AND i.tenant_id = _tenant)
  ) THEN RAISE EXCEPTION 'invalid_ingredient'; END IF;

  DELETE FROM public.product_ingredients WHERE product_id = _product_id;
  INSERT INTO public.product_ingredients (tenant_id, product_id, ingredient_id, custom_name, quantity, unit_cost)
  SELECT _tenant, _product_id, i.id,
    CASE WHEN i.id IS NULL THEN btrim(e ->> 'custom_name') END,
    (e ->> 'quantity')::numeric,
    -- A registered ingredient always uses its current price
    COALESCE(i.cost_per_unit, (e ->> 'unit_cost')::numeric, 0)
  FROM jsonb_array_elements(_items) e
  LEFT JOIN public.ingredients i ON i.id = NULLIF(e ->> 'ingredient_id', '')::uuid;

  INSERT INTO public.product_pricing (product_id, tenant_id, target_cmv_percent)
  VALUES (_product_id, _tenant, COALESCE(_target_cmv_percent, 30))
  ON CONFLICT (product_id) DO UPDATE SET
    target_cmv_percent = COALESCE(_target_cmv_percent, public.product_pricing.target_cmv_percent);
  PERFORM public.refresh_product_pricing(_product_id);

  RETURN (SELECT jsonb_build_object('cost_price', p.cost_price, 'target_cmv_percent', p.target_cmv_percent,
    'profit_margin_percent', p.profit_margin_percent) FROM public.product_pricing p WHERE p.product_id = _product_id);
END $function$;