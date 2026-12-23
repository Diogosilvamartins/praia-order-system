CREATE TABLE public.product_ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  -- Null for a quick one-off cost, which carries custom_name instead
  ingredient_id uuid REFERENCES public.ingredients(id) ON DELETE RESTRICT,
  custom_name text CHECK (char_length(custom_name) <= 80),
  quantity numeric NOT NULL CHECK (quantity > 0 AND quantity <= 100000),
  unit_cost numeric NOT NULL DEFAULT 0 CHECK (unit_cost >= 0 AND unit_cost <= 1000000),
  total_cost numeric GENERATED ALWAYS AS (round(quantity * unit_cost, 4)) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_ingredients_one_source CHECK ((ingredient_id IS NOT NULL) <> (COALESCE(btrim(custom_name), '') <> '')),
  CONSTRAINT product_ingredients_unique_ingredient UNIQUE (product_id, ingredient_id)
);
CREATE INDEX product_ingredients_tenant_product_idx ON public.product_ingredients (tenant_id, product_id);
CREATE INDEX product_ingredients_ingredient_idx ON public.product_ingredients (ingredient_id);
-- Read-only for the browser: writes go through save_product_recipe
GRANT SELECT ON public.product_ingredients TO authenticated;
GRANT ALL ON public.product_ingredients TO service_role;
ALTER TABLE public.product_ingredients ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant isolation" ON public.product_ingredients AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.get_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.get_user_tenant_ids()));
CREATE POLICY "Owner or manager reads product ingredients" ON public.product_ingredients FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.admin_tenant_ids()));

-- Internal cost data lives outside menu_items, which customers and all staff can read
CREATE TABLE public.product_pricing (
  product_id uuid PRIMARY KEY REFERENCES public.menu_items(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  cost_price numeric NOT NULL DEFAULT 0,
  target_cmv_percent numeric NOT NULL DEFAULT 30 CHECK (target_cmv_percent > 0 AND target_cmv_percent <= 100),
  profit_margin_percent numeric,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX product_pricing_tenant_idx ON public.product_pricing (tenant_id);
GRANT SELECT ON public.product_pricing TO authenticated;
GRANT ALL ON public.product_pricing TO service_role;
ALTER TABLE public.product_pricing ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant isolation" ON public.product_pricing AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.get_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.get_user_tenant_ids()));
CREATE POLICY "Owner or manager reads product pricing" ON public.product_pricing FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.admin_tenant_ids()));

-- Recomputes cost and margin of one product from its recipe and sale price
CREATE FUNCTION public.refresh_product_pricing(_product_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.product_pricing (product_id, tenant_id, cost_price, profit_margin_percent)
  SELECT m.id, m.tenant_id, c.cost,
    CASE WHEN m.price > 0 THEN round((m.price - c.cost) / m.price * 100, 2) END
  FROM public.menu_items m
  CROSS JOIN LATERAL (SELECT COALESCE(sum(pi.total_cost), 0) AS cost FROM public.product_ingredients pi WHERE pi.product_id = m.id) c
  WHERE m.id = _product_id
  ON CONFLICT (product_id) DO UPDATE SET
    cost_price = EXCLUDED.cost_price, profit_margin_percent = EXCLUDED.profit_margin_percent, updated_at = now()
$$;
REVOKE EXECUTE ON FUNCTION public.refresh_product_pricing(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.trg_refresh_product_pricing() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'menu_items' THEN
    IF EXISTS (SELECT 1 FROM public.product_pricing WHERE product_id = NEW.id) THEN
      PERFORM public.refresh_product_pricing(NEW.id);
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.refresh_product_pricing(OLD.product_id);
  ELSE
    PERFORM public.refresh_product_pricing(NEW.product_id);
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.trg_refresh_product_pricing() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER product_ingredients_refresh_pricing AFTER INSERT OR UPDATE OR DELETE ON public.product_ingredients
  FOR EACH ROW EXECUTE FUNCTION public.trg_refresh_product_pricing();
CREATE TRIGGER menu_items_refresh_pricing AFTER UPDATE OF price ON public.menu_items
  FOR EACH ROW EXECUTE FUNCTION public.trg_refresh_product_pricing();

-- A new ingredient price reaches every product that uses it
CREATE FUNCTION public.trg_ingredient_cost_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.cost_per_unit IS DISTINCT FROM OLD.cost_per_unit THEN
    UPDATE public.product_ingredients SET unit_cost = NEW.cost_per_unit WHERE ingredient_id = NEW.id;
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.trg_ingredient_cost_changed() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER ingredients_cost_changed AFTER UPDATE OF cost_per_unit ON public.ingredients
  FOR EACH ROW EXECUTE FUNCTION public.trg_ingredient_cost_changed();

-- Replaces the whole recipe of a product; owner or manager only
CREATE FUNCTION public.save_product_recipe(_product_id uuid, _items jsonb, _target_cmv_percent numeric DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _tenant uuid;
BEGIN
  SELECT m.tenant_id INTO _tenant FROM public.menu_items m WHERE m.id = _product_id;
  IF _tenant IS NULL OR _tenant NOT IN (SELECT public.admin_tenant_ids()) THEN RAISE EXCEPTION 'not_allowed'; END IF;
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
END $$;
REVOKE EXECUTE ON FUNCTION public.save_product_recipe(uuid, jsonb, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_product_recipe(uuid, jsonb, numeric) TO authenticated, service_role;

-- Stock is deducted from the new recipe table
CREATE OR REPLACE FUNCTION public.deduct_stock_on_order() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  UPDATE public.ingredients
  SET stock_quantity = stock_quantity - (pi.quantity * NEW.quantity), updated_at = now()
  FROM public.product_ingredients pi
  WHERE pi.product_id = NEW.menu_item_id AND pi.ingredient_id = ingredients.id;
  RETURN NEW;
END;
$function$;
COMMENT ON TABLE public.recipe_items IS 'DEPRECATED: replaced by product_ingredients';

-- Ingredient costs are internal: only owner or manager of the establishment reads them
DROP POLICY "Staff can read ingredients" ON public.ingredients;
CREATE POLICY "Owner or manager reads ingredients" ON public.ingredients FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.admin_tenant_ids()));
DROP POLICY "Staff can read recipe_items" ON public.recipe_items;
CREATE POLICY "Owner or manager reads recipe_items" ON public.recipe_items FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.admin_tenant_ids()));