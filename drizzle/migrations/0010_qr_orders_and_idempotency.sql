ALTER TABLE public.tables ADD COLUMN qr_token uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.tables ADD CONSTRAINT tables_qr_token_key UNIQUE (qr_token);
ALTER TABLE public.orders ADD COLUMN client_request_id uuid;
ALTER TABLE public.orders ADD CONSTRAINT orders_client_request_id_key UNIQUE (client_request_id);
ALTER TABLE public.tenants ADD COLUMN logo_url text;

CREATE FUNCTION public.active_tenant_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.tenants WHERE is_active
$$;
REVOKE EXECUTE ON FUNCTION public.active_tenant_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.active_tenant_ids() TO anon, authenticated, service_role;

-- Customers no longer touch orders, items or splits directly
DROP POLICY "Create new orders" ON public.orders;
DROP POLICY "Read recent orders or staff" ON public.orders;
CREATE POLICY "Staff create orders" ON public.orders FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff read orders" ON public.orders FOR SELECT TO authenticated USING ((SELECT public.is_staff()));

DROP POLICY "Add items to new orders" ON public.order_items;
DROP POLICY "Read items of visible orders" ON public.order_items;
CREATE POLICY "Staff add order items" ON public.order_items FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff read order items" ON public.order_items FOR SELECT TO authenticated USING ((SELECT public.is_staff()));

DROP POLICY "Remove splits of visible items" ON public.order_item_splits;
DROP POLICY "Split visible items" ON public.order_item_splits;
DROP POLICY "Read splits of visible items" ON public.order_item_splits;
CREATE POLICY "Staff read splits" ON public.order_item_splits FOR SELECT TO authenticated USING ((SELECT public.is_staff()));
CREATE POLICY "Staff add splits" ON public.order_item_splits FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff remove splits" ON public.order_item_splits FOR DELETE TO authenticated USING ((SELECT public.is_staff()));

-- Public menu: only available items and categories of active establishments
DROP POLICY "Allow public read menu_items" ON public.menu_items;
CREATE POLICY "Public read available menu_items" ON public.menu_items FOR SELECT TO anon
  USING (available AND tenant_id IN (SELECT public.active_tenant_ids()));
CREATE POLICY "Signed-in read menu_items" ON public.menu_items FOR SELECT TO authenticated USING (true);

DROP POLICY "Public read categories" ON public.categories;
CREATE POLICY "Public read categories" ON public.categories FOR SELECT TO anon
  USING (tenant_id IN (SELECT public.active_tenant_ids()));

-- Establishment shown on the public menu (no billing data)
CREATE FUNCTION public.get_tenant_public(_slug text DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug, 'logo_url', t.logo_url, 'service_fee_percent', t.service_fee_percent)
  FROM public.tenants t
  WHERE t.is_active AND (_slug IS NULL OR t.slug = lower(btrim(_slug)))
  ORDER BY t.created_at
  LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.get_tenant_public(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_tenant_public(text) TO anon, authenticated, service_role;

-- Table lookup by QR token (old QR codes carrying the table id keep working)
CREATE OR REPLACE FUNCTION public.get_table_public(_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT jsonb_build_object('id', t.id, 'qr_token', t.qr_token, 'name', t.name, 'status', t.status,
    'assigned_waiter_id', t.assigned_waiter_id, 'tenant_id', t.tenant_id, 'tenant_active', tn.is_active)
  FROM public.tables t JOIN public.tenants tn ON tn.id = t.tenant_id
  WHERE t.qr_token = _id OR t.id = _id
  ORDER BY (t.qr_token = _id) DESC
  LIMIT 1
$function$;

-- One round (order + items) in a single transaction, at menu prices, idempotent by client_request_id
CREATE FUNCTION public._place_order(_tenant uuid, _table_name text, _items jsonb, _client_request_id uuid, _guest_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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

  SELECT count(*), count(m.id), COALESCE(sum(m.price * i.quantity), 0), bool_and(i.quantity BETWEEN 1 AND 99)
  INTO _count, _valid, _total, _qty_ok
  FROM (
    SELECT (e ->> 'menu_item_id')::uuid AS menu_item_id, (e ->> 'quantity')::integer AS quantity
    FROM jsonb_array_elements(_items) e
  ) i
  LEFT JOIN public.menu_items m ON m.id = i.menu_item_id AND m.tenant_id = _tenant AND m.available;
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
END $$;
REVOKE EXECUTE ON FUNCTION public._place_order(uuid, text, jsonb, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Customer order from the table QR code
CREATE FUNCTION public.submit_qr_order(_qr_token uuid, _items jsonb, _client_request_id uuid, _guest_token uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _t record;
  _guest uuid;
  _res jsonb;
BEGIN
  SELECT t.id, t.name, t.tenant_id, tn.is_active INTO _t
  FROM public.tables t JOIN public.tenants tn ON tn.id = t.tenant_id
  WHERE t.qr_token = _qr_token;
  IF NOT FOUND THEN RAISE EXCEPTION 'table_not_found'; END IF;
  IF NOT _t.is_active THEN RAISE EXCEPTION 'tenant_inactive'; END IF;
  IF _guest_token IS NOT NULL THEN
    SELECT g.id INTO _guest FROM public.table_guests g WHERE g.session_token = _guest_token AND g.table_id = _t.id;
  END IF;

  _res := public._place_order(_t.tenant_id, _t.name, _items, _client_request_id, _guest);
  IF NOT (_res ->> 'duplicate')::boolean THEN
    UPDATE public.tables SET status = 'occupied', current_order_id = (_res ->> 'id')::uuid WHERE id = _t.id;
  END IF;
  RETURN _res;
END $$;
REVOKE EXECUTE ON FUNCTION public.submit_qr_order(uuid, jsonb, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_qr_order(uuid, jsonb, uuid, uuid) TO anon, authenticated, service_role;

-- Order from the public menu of one establishment
CREATE FUNCTION public.submit_public_order(_slug text, _items jsonb, _client_request_id uuid, _table_name text DEFAULT 'Online')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _tenant uuid;
BEGIN
  SELECT t.id INTO _tenant FROM public.tenants t
  WHERE t.is_active AND (_slug IS NULL OR t.slug = lower(btrim(_slug)))
  ORDER BY t.created_at LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'tenant_inactive'; END IF;
  RETURN public._place_order(_tenant, _table_name, _items, _client_request_id, NULL);
END $$;
REVOKE EXECUTE ON FUNCTION public.submit_public_order(text, jsonb, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_public_order(text, jsonb, uuid, text) TO anon, authenticated, service_role;

-- Order sent by the staff (waiter, cashier)
CREATE FUNCTION public.submit_order(_tenant_id uuid, _table_name text, _items jsonb, _client_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_staff() OR _tenant_id NOT IN (SELECT public.get_user_tenant_ids()) THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  RETURN public._place_order(_tenant_id, _table_name, _items, _client_request_id, NULL);
END $$;
REVOKE EXECUTE ON FUNCTION public.submit_order(uuid, text, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_order(uuid, text, jsonb, uuid) TO authenticated, service_role;

-- Orders of one table, for the customer screen
CREATE FUNCTION public.get_qr_orders(_qr_token uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(
    to_jsonb(o) - 'client_request_id' || jsonb_build_object('order_items', (
      SELECT COALESCE(jsonb_agg(to_jsonb(oi) || jsonb_build_object('menu_items', jsonb_build_object('name', m.name))), '[]'::jsonb)
      FROM public.order_items oi JOIN public.menu_items m ON m.id = oi.menu_item_id
      WHERE oi.order_id = o.id
    )) ORDER BY o.created_at DESC), '[]'::jsonb)
  FROM public.tables t
  JOIN public.orders o ON o.tenant_id = t.tenant_id AND o.table_name = t.name
  WHERE t.qr_token = _qr_token
    AND o.status IN ('novo', 'preparando', 'pronto', 'entregue')
    AND o.created_at > now() - interval '24 hours'
$$;
REVOKE EXECUTE ON FUNCTION public.get_qr_orders(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_qr_orders(uuid) TO anon, authenticated, service_role;

CREATE FUNCTION public.get_qr_splits(_qr_token uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('order_item_id', s.order_item_id, 'guest_id', s.guest_id)), '[]'::jsonb)
  FROM public.tables t
  JOIN public.orders o ON o.tenant_id = t.tenant_id AND o.table_name = t.name
  JOIN public.order_items oi ON oi.order_id = o.id
  JOIN public.order_item_splits s ON s.order_item_id = oi.id
  WHERE t.qr_token = _qr_token AND o.created_at > now() - interval '24 hours'
$$;
REVOKE EXECUTE ON FUNCTION public.get_qr_splits(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_qr_splits(uuid) TO anon, authenticated, service_role;

-- A guest of the table adds or removes someone from the split of one item
CREATE FUNCTION public.guest_toggle_split(_token uuid, _table_id uuid, _order_item_id uuid, _guest_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _owner uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.table_guests g WHERE g.session_token = _token AND g.table_id = _table_id) THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.table_guests g WHERE g.id = _guest_id AND g.table_id = _table_id) THEN RETURN false; END IF;

  SELECT oi.guest_id INTO _owner
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  JOIN public.tables t ON t.id = _table_id AND t.tenant_id = o.tenant_id AND t.name = o.table_name
  WHERE oi.id = _order_item_id;
  IF NOT FOUND THEN RETURN false; END IF;

  IF EXISTS (SELECT 1 FROM public.order_item_splits WHERE order_item_id = _order_item_id AND guest_id = _guest_id) THEN
    DELETE FROM public.order_item_splits WHERE order_item_id = _order_item_id AND guest_id = _guest_id;
    -- With one person left the item goes back to its original owner
    IF (SELECT count(*) FROM public.order_item_splits WHERE order_item_id = _order_item_id) <= 1 THEN
      DELETE FROM public.order_item_splits WHERE order_item_id = _order_item_id;
    END IF;
  ELSIF EXISTS (SELECT 1 FROM public.order_item_splits WHERE order_item_id = _order_item_id) THEN
    INSERT INTO public.order_item_splits (order_item_id, guest_id) VALUES (_order_item_id, _guest_id);
  ELSIF _owner IS NOT NULL THEN
    INSERT INTO public.order_item_splits (order_item_id, guest_id)
    SELECT _order_item_id, g FROM (SELECT DISTINCT unnest(ARRAY[_owner, _guest_id]) AS g) x;
  END IF;
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.guest_toggle_split(uuid, uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guest_toggle_split(uuid, uuid, uuid, uuid) TO anon, authenticated, service_role;

-- Order tracking page: one order by its id
CREATE FUNCTION public.get_order_public(_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT to_jsonb(o) - 'client_request_id' || jsonb_build_object('order_items', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', oi.id, 'quantity', oi.quantity, 'unit_price', oi.unit_price,
      'menu_items', jsonb_build_object('name', m.name))), '[]'::jsonb)
    FROM public.order_items oi JOIN public.menu_items m ON m.id = oi.menu_item_id
    WHERE oi.order_id = o.id
  ))
  FROM public.orders o WHERE o.id = _id
$$;
REVOKE EXECUTE ON FUNCTION public.get_order_public(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_order_public(uuid) TO anon, authenticated, service_role;