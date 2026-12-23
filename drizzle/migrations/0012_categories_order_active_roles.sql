ALTER TABLE public.categories
  ADD COLUMN display_order integer NOT NULL DEFAULT 0,
  ADD COLUMN is_active boolean NOT NULL DEFAULT true;
UPDATE public.categories SET display_order = sort_order;
COMMENT ON COLUMN public.categories.sort_order IS 'DEPRECATED: replaced by display_order';
ALTER TABLE public.categories ADD CONSTRAINT categories_tenant_id_name_key UNIQUE (tenant_id, name);
CREATE INDEX categories_tenant_display_idx ON public.categories (tenant_id, display_order);

-- Establishments the caller manages (owner or manager; the developer manages all)
CREATE FUNCTION public.admin_tenant_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id FROM public.tenants t
  WHERE EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role = 'owner')
  UNION
  SELECT m.tenant_id FROM public.tenant_members m
  WHERE m.user_id = auth.uid() AND m.role IN ('owner', 'manager')
$$;
REVOKE EXECUTE ON FUNCTION public.admin_tenant_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_tenant_ids() TO authenticated, service_role;

DROP POLICY "Admin can insert categories" ON public.categories;
DROP POLICY "Admin can update categories" ON public.categories;
DROP POLICY "Admin can delete categories" ON public.categories;
CREATE POLICY "Owner or manager inserts categories" ON public.categories FOR INSERT TO authenticated
  WITH CHECK (tenant_id IN (SELECT public.admin_tenant_ids()));
CREATE POLICY "Owner or manager updates categories" ON public.categories FOR UPDATE TO authenticated
  USING (tenant_id IN (SELECT public.admin_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.admin_tenant_ids()));
CREATE POLICY "Owner or manager deletes categories" ON public.categories FOR DELETE TO authenticated
  USING (tenant_id IN (SELECT public.admin_tenant_ids()));

DROP POLICY "Public read categories" ON public.categories;
CREATE POLICY "Public read active categories" ON public.categories FOR SELECT TO anon
  USING (is_active AND tenant_id IN (SELECT public.active_tenant_ids()));

-- Items of an inactive category are hidden from customers
DROP POLICY "Public read available menu_items" ON public.menu_items;
CREATE POLICY "Public read available menu_items" ON public.menu_items FOR SELECT TO anon
  USING (
    available
    AND tenant_id IN (SELECT public.active_tenant_ids())
    AND (category_id IS NULL OR category_id IN (SELECT c.id FROM public.categories c WHERE c.is_active))
  );

CREATE OR REPLACE FUNCTION public.create_tenant_with_owner(_name text, _slug text, _service_fee_percent numeric DEFAULT 10)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  _uid uuid := auth.uid();
  _n text := btrim(COALESCE(_name, ''));
  _s text := lower(btrim(COALESCE(_slug, '')));
  _tenant uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _uid) THEN RAISE EXCEPTION 'profile_missing'; END IF;
  -- Staff of an establishment cannot promote themselves by opening another one
  IF EXISTS (SELECT 1 FROM public.tenant_members WHERE user_id = _uid)
     AND NOT EXISTS (SELECT 1 FROM public.tenant_members WHERE user_id = _uid AND role = 'owner')
     AND NOT public.has_role(_uid, 'owner'::public.app_role) THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  IF length(_n) < 2 OR length(_n) > 80 THEN RAISE EXCEPTION 'invalid_name'; END IF;
  IF length(_s) < 3 OR length(_s) > 40 OR _s !~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN RAISE EXCEPTION 'invalid_slug'; END IF;
  IF _service_fee_percent IS NULL OR _service_fee_percent < 0 OR _service_fee_percent > 100 THEN
    RAISE EXCEPTION 'invalid_fee';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tenants WHERE slug = _s) THEN RAISE EXCEPTION 'slug_taken'; END IF;

  INSERT INTO public.tenants (name, slug, service_fee_percent)
  VALUES (_n, _s, _service_fee_percent) RETURNING id INTO _tenant;

  INSERT INTO public.tenant_members (tenant_id, user_id, role) VALUES (_tenant, _uid, 'owner');
  INSERT INTO public.user_roles (user_id, role) VALUES (_uid, 'admin') ON CONFLICT (user_id, role) DO NOTHING;

  -- Starting categories, so the owner does not begin with an empty panel
  INSERT INTO public.categories (tenant_id, name, emoji, preparation_area, display_order, sort_order)
  VALUES
    (_tenant, 'Bebidas', '🥤', 'balcao', 1, 1),
    (_tenant, 'Petiscos e Entradas', '🍤', 'cozinha', 2, 2),
    (_tenant, 'Pratos Principais', '🍽️', 'cozinha', 3, 3);

  RETURN _tenant;
END $function$;

CREATE OR REPLACE FUNCTION public._place_order(_tenant uuid, _table_name text, _items jsonb, _client_request_id uuid, _guest_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  _order_id uuid;
  _order_number integer;
  _order_tenant uuid;
  _total numeric;
  _count integer;
  _valid integer;
  _qty_ok boolean;
  _name text := btrim(COALESCE(_table_name, ''));
BEGIN
  IF _client_request_id IS NULL THEN RAISE EXCEPTION 'request_id_required'; END IF;
  IF length(_name) < 1 OR length(_name) > 100 THEN RAISE EXCEPTION 'invalid_table_name'; END IF;

  SELECT id, order_number, tenant_id INTO _order_id, _order_number, _order_tenant
  FROM public.orders WHERE client_request_id = _client_request_id;
  IF FOUND THEN
    IF _order_tenant <> _tenant THEN RAISE EXCEPTION 'request_id_conflict'; END IF;
    RETURN jsonb_build_object('id', _order_id, 'order_number', _order_number, 'duplicate', true);
  END IF;

  IF _items IS NULL OR jsonb_typeof(_items) <> 'array'
     OR jsonb_array_length(_items) < 1 OR jsonb_array_length(_items) > 100 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  -- Only available items of this establishment, in an active category
  SELECT count(*), count(m.id), COALESCE(sum(m.price * i.quantity), 0), bool_and(i.quantity BETWEEN 1 AND 99)
  INTO _count, _valid, _total, _qty_ok
  FROM (
    SELECT (e ->> 'menu_item_id')::uuid AS menu_item_id, (e ->> 'quantity')::integer AS quantity
    FROM jsonb_array_elements(_items) e
  ) i
  LEFT JOIN public.menu_items m ON m.id = i.menu_item_id AND m.tenant_id = _tenant AND m.available
    AND NOT EXISTS (SELECT 1 FROM public.categories c WHERE c.id = m.category_id AND NOT c.is_active);
  IF NOT COALESCE(_qty_ok, false) THEN RAISE EXCEPTION 'invalid_quantity'; END IF;
  IF _valid <> _count THEN RAISE EXCEPTION 'item_unavailable'; END IF;

  BEGIN
    INSERT INTO public.orders (tenant_id, table_name, total, status, client_request_id)
    VALUES (_tenant, _name, _total, 'novo', _client_request_id)
    RETURNING id, order_number INTO _order_id, _order_number;
  EXCEPTION WHEN unique_violation THEN
    SELECT id, order_number INTO _order_id, _order_number
    FROM public.orders WHERE client_request_id = _client_request_id AND tenant_id = _tenant;
    IF NOT FOUND THEN RAISE; END IF;
    RETURN jsonb_build_object('id', _order_id, 'order_number', _order_number, 'duplicate', true);
  END;

  INSERT INTO public.order_items (order_id, menu_item_id, quantity, unit_price, notes, guest_id, tenant_id)
  SELECT _order_id, m.id, (e ->> 'quantity')::integer, m.price, NULLIF(left(btrim(COALESCE(e ->> 'notes', '')), 300), ''), _guest_id, _tenant
  FROM jsonb_array_elements(_items) e
  JOIN public.menu_items m ON m.id = (e ->> 'menu_item_id')::uuid;

  RETURN jsonb_build_object('id', _order_id, 'order_number', _order_number, 'duplicate', false);
END $function$;