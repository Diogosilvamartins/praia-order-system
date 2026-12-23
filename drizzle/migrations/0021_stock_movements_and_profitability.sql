CREATE TABLE public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  type text NOT NULL CHECK (type IN ('in', 'out', 'adjustment')),
  -- Positive for in/out; an adjustment carries the signed difference
  quantity numeric NOT NULL CHECK (quantity <> 0 AND (type = 'adjustment' OR quantity > 0)),
  reason text CHECK (char_length(reason) <= 200),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_movements_tenant_created_idx ON public.stock_movements (tenant_id, created_at DESC);
CREATE INDEX stock_movements_ingredient_idx ON public.stock_movements (ingredient_id, created_at DESC);
CREATE INDEX stock_movements_order_idx ON public.stock_movements (order_id) WHERE order_id IS NOT NULL;
REVOKE ALL ON public.stock_movements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.stock_movements TO authenticated;
GRANT ALL ON public.stock_movements TO service_role;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant isolation" ON public.stock_movements AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.get_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.get_user_tenant_ids()));
CREATE POLICY "Owner or manager reads stock movements" ON public.stock_movements FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.admin_tenant_ids()));

-- Every movement changes the ingredient's stock
CREATE FUNCTION public.trg_apply_stock_movement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- A movement that only records a manual edit must not change the stock again
  IF current_setting('app.stock_logging', true) = '1' THEN RETURN NULL; END IF;
  PERFORM set_config('app.stock_applying', '1', true);
  UPDATE public.ingredients
  SET stock_quantity = stock_quantity + CASE NEW.type WHEN 'out' THEN -NEW.quantity ELSE NEW.quantity END, updated_at = now()
  WHERE id = NEW.ingredient_id;
  PERFORM set_config('app.stock_applying', '', true);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.trg_apply_stock_movement() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER stock_movements_apply AFTER INSERT ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.trg_apply_stock_movement();

-- A stock value typed by hand is kept in the history as an adjustment
CREATE FUNCTION public.trg_log_manual_stock_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _delta numeric := NEW.stock_quantity - CASE WHEN TG_OP = 'INSERT' THEN 0 ELSE OLD.stock_quantity END;
BEGIN
  IF current_setting('app.stock_applying', true) = '1' OR _delta = 0 THEN RETURN NULL; END IF;
  PERFORM set_config('app.stock_logging', '1', true);
  INSERT INTO public.stock_movements (tenant_id, ingredient_id, type, quantity, reason)
  VALUES (NEW.tenant_id, NEW.id, 'adjustment', _delta, CASE WHEN TG_OP = 'INSERT' THEN 'Estoque inicial' ELSE 'Ajuste manual' END);
  PERFORM set_config('app.stock_logging', '', true);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.trg_log_manual_stock_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER ingredients_log_stock_change AFTER INSERT OR UPDATE OF stock_quantity ON public.ingredients
  FOR EACH ROW EXECUTE FUNCTION public.trg_log_manual_stock_change();

-- Deducts the recipe once when the order goes to preparation, and gives it back on cancellation
CREATE FUNCTION public.trg_order_stock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _deducted boolean;
BEGIN
  IF NEW.status = OLD.status THEN RETURN NULL; END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.stock_movements sm WHERE sm.order_id = NEW.id
    GROUP BY sm.ingredient_id
    HAVING sum(CASE sm.type WHEN 'out' THEN sm.quantity WHEN 'in' THEN -sm.quantity ELSE 0 END) > 0
  ) INTO _deducted;

  IF NEW.status IN ('preparando', 'pronto', 'entregue') AND NOT _deducted THEN
    INSERT INTO public.stock_movements (tenant_id, ingredient_id, order_id, type, quantity, reason)
    SELECT NEW.tenant_id, pi.ingredient_id, NEW.id, 'out', sum(pi.quantity * oi.quantity), 'Pedido #' || NEW.order_number
    FROM public.order_items oi
    JOIN public.product_ingredients pi ON pi.product_id = oi.menu_item_id AND pi.ingredient_id IS NOT NULL
    WHERE oi.order_id = NEW.id
    GROUP BY pi.ingredient_id;
  ELSIF NEW.status = 'cancelado' AND _deducted THEN
    INSERT INTO public.stock_movements (tenant_id, ingredient_id, order_id, type, quantity, reason)
    SELECT NEW.tenant_id, sm.ingredient_id, NEW.id, 'in',
      sum(CASE sm.type WHEN 'out' THEN sm.quantity WHEN 'in' THEN -sm.quantity ELSE 0 END),
      'Estorno do pedido #' || NEW.order_number || ' (cancelado)'
    FROM public.stock_movements sm WHERE sm.order_id = NEW.id
    GROUP BY sm.ingredient_id
    HAVING sum(CASE sm.type WHEN 'out' THEN sm.quantity WHEN 'in' THEN -sm.quantity ELSE 0 END) > 0;
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.trg_order_stock() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER orders_stock AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.trg_order_stock();

-- The old deduction ran when the order was created, with no history and no reversal
DROP TRIGGER trg_deduct_stock ON public.order_items;
DROP FUNCTION public.deduct_stock_on_order();

-- Purchase / stock entry, optionally with the new unit cost
CREATE FUNCTION public.register_stock_entry(_ingredient_id uuid, _quantity numeric, _unit_cost numeric DEFAULT NULL, _reason text DEFAULT NULL)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _tenant uuid;
BEGIN
  SELECT i.tenant_id INTO _tenant FROM public.ingredients i WHERE i.id = _ingredient_id;
  IF _tenant IS NULL OR _tenant NOT IN (SELECT public.admin_tenant_ids()) THEN RAISE EXCEPTION 'not_allowed'; END IF;
  IF _quantity IS NULL OR _quantity <= 0 OR _quantity > 1000000 THEN RAISE EXCEPTION 'invalid_quantity'; END IF;
  IF _unit_cost IS NOT NULL AND (_unit_cost < 0 OR _unit_cost > 1000000) THEN RAISE EXCEPTION 'invalid_unit_cost'; END IF;
  INSERT INTO public.stock_movements (tenant_id, ingredient_id, type, quantity, reason)
  VALUES (_tenant, _ingredient_id, 'in', _quantity, COALESCE(NULLIF(left(btrim(_reason), 200), ''), 'Entrada de estoque / compra'));
  IF _unit_cost IS NOT NULL THEN
    UPDATE public.ingredients SET cost_per_unit = _unit_cost WHERE id = _ingredient_id;
  END IF;
  RETURN (SELECT stock_quantity FROM public.ingredients WHERE id = _ingredient_id);
END $$;
REVOKE EXECUTE ON FUNCTION public.register_stock_entry(uuid, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_stock_entry(uuid, numeric, numeric, text) TO authenticated, service_role;

-- Product cost at the moment of the sale; kept apart from order_items, which all staff can read
CREATE TABLE public.order_item_costs (
  order_item_id uuid PRIMARY KEY REFERENCES public.order_items(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  unit_cost numeric NOT NULL
);
CREATE INDEX order_item_costs_tenant_idx ON public.order_item_costs (tenant_id);
REVOKE ALL ON public.order_item_costs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.order_item_costs TO authenticated;
GRANT ALL ON public.order_item_costs TO service_role;
ALTER TABLE public.order_item_costs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant isolation" ON public.order_item_costs AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.get_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.get_user_tenant_ids()));
CREATE POLICY "Owner or manager reads order item costs" ON public.order_item_costs FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.admin_tenant_ids()));

CREATE FUNCTION public.trg_snapshot_order_item_cost() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.order_item_costs (order_item_id, tenant_id, unit_cost)
  SELECT NEW.id, NEW.tenant_id, pp.cost_price FROM public.product_pricing pp WHERE pp.product_id = NEW.menu_item_id;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.trg_snapshot_order_item_cost() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER order_items_snapshot_cost AFTER INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.trg_snapshot_order_item_cost();

-- Sales, cost and target per product in a period; cancelled orders are left out
CREATE FUNCTION public.get_profitability_report(_tenant_id uuid, _from timestamptz, _to timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _tenant_id IS NULL OR _tenant_id NOT IN (SELECT public.admin_tenant_ids()) THEN RAISE EXCEPTION 'not_allowed'; END IF;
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
END $$;
REVOKE EXECUTE ON FUNCTION public.get_profitability_report(uuid, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_profitability_report(uuid, timestamptz, timestamptz) TO authenticated, service_role;