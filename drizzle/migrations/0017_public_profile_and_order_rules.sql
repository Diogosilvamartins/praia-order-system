-- Pure rule: is a place with these hours open at this local date and time?
-- Days are sun..sat with {closed, open, close}; close earlier than open means it runs past midnight.
CREATE FUNCTION public.hours_open_at(_hours jsonb, _local timestamp) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  _keys text[] := ARRAY['sun','mon','tue','wed','thu','fri','sat'];
  _dow int := extract(dow FROM _local)::int;
  _now time := date_trunc('minute', _local)::time;
  _d jsonb;
  _o time;
  _c time;
BEGIN
  IF _hours IS NULL OR _hours = '{}'::jsonb THEN RETURN true; END IF;
  _d := _hours -> _keys[_dow + 1];
  IF _d IS NULL THEN RETURN true; END IF;
  IF NOT COALESCE((_d ->> 'closed')::boolean, false) THEN
    _o := (_d ->> 'open')::time; _c := (_d ->> 'close')::time;
    IF _o <= _c THEN
      IF _now BETWEEN _o AND _c THEN RETURN true; END IF;
    ELSIF _now >= _o THEN
      RETURN true;
    END IF;
  END IF;
  -- Still inside yesterday's period that crossed midnight
  _d := _hours -> _keys[((_dow + 6) % 7) + 1];
  IF _d IS NOT NULL AND NOT COALESCE((_d ->> 'closed')::boolean, false) THEN
    _o := (_d ->> 'open')::time; _c := (_d ->> 'close')::time;
    IF _c < _o AND _now <= _c THEN RETURN true; END IF;
  END IF;
  RETURN false;
EXCEPTION WHEN others THEN
  RETURN true;
END $$;

CREATE FUNCTION public.tenant_is_open(_tenant_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT t.is_active AND t.is_open AND public.hours_open_at(t.opening_hours, (now() AT TIME ZONE 'America/Sao_Paulo'))
    FROM public.tenants t WHERE t.id = _tenant_id), false)
$$;

-- Why a customer order cannot be placed now: 'tenant_closed', 'below_minimum' or null
CREATE FUNCTION public.public_order_block(_tenant_id uuid, _total numeric) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN NOT public.tenant_is_open(_tenant_id) THEN 'tenant_closed'
    WHEN _total IS NOT NULL AND _total < (SELECT t.min_order_amount FROM public.tenants t WHERE t.id = _tenant_id) THEN 'below_minimum'
  END
$$;
REVOKE EXECUTE ON FUNCTION public.tenant_is_open(uuid), public.public_order_block(uuid, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tenant_is_open(uuid), public.public_order_block(uuid, numeric) TO service_role;

CREATE OR REPLACE FUNCTION public.get_tenant_public(_slug text DEFAULT NULL::text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug, 'logo_url', t.logo_url, 'service_fee_percent', t.service_fee_percent,
    'banner_url', t.banner_url, 'primary_color', t.primary_color, 'description', t.description,
    'prep_time_minutes', t.prep_time_minutes, 'min_order_amount', t.min_order_amount,
    'open_now', public.tenant_is_open(t.id))
  FROM public.tenants t
  WHERE t.is_active AND (_slug IS NULL OR t.slug = lower(btrim(_slug)))
  ORDER BY t.created_at
  LIMIT 1
$function$;

CREATE OR REPLACE FUNCTION public.get_table_public(_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT jsonb_build_object('id', t.id, 'qr_token', t.qr_token, 'name', t.name, 'status', t.status,
    'assigned_waiter_id', t.assigned_waiter_id, 'tenant_id', t.tenant_id, 'tenant_active', tn.is_active,
    'tenant_name', tn.name, 'logo_url', tn.logo_url, 'banner_url', tn.banner_url, 'primary_color', tn.primary_color,
    'description', tn.description, 'prep_time_minutes', tn.prep_time_minutes,
    'service_fee_percent', tn.service_fee_percent, 'open_now', public.tenant_is_open(tn.id))
  FROM public.tables t JOIN public.tenants tn ON tn.id = t.tenant_id
  WHERE t.qr_token = _id OR t.id = _id
  ORDER BY (t.qr_token = _id) DESC
  LIMIT 1
$function$;

CREATE OR REPLACE FUNCTION public.submit_qr_order(_qr_token uuid, _items jsonb, _client_request_id uuid, _guest_token uuid DEFAULT NULL::uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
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
  -- A retry of an order already placed still gets its answer after closing time
  IF NOT EXISTS (SELECT 1 FROM public.orders WHERE client_request_id = _client_request_id)
     AND NOT public.tenant_is_open(_t.tenant_id) THEN
    RAISE EXCEPTION 'tenant_closed';
  END IF;
  IF _guest_token IS NOT NULL THEN
    SELECT g.id INTO _guest FROM public.table_guests g WHERE g.session_token = _guest_token AND g.table_id = _t.id;
  END IF;

  _res := public._place_order(_t.tenant_id, _t.name, _items, _client_request_id, _guest);
  IF NOT (_res ->> 'duplicate')::boolean THEN
    UPDATE public.tables SET status = 'occupied', current_order_id = (_res ->> 'id')::uuid WHERE id = _t.id;
  END IF;
  RETURN _res;
END $function$;

CREATE OR REPLACE FUNCTION public.submit_public_order(_slug text, _items jsonb, _client_request_id uuid, _table_name text DEFAULT 'Online'::text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  _tenant uuid;
  _total numeric;
  _block text;
BEGIN
  SELECT t.id INTO _tenant FROM public.tenants t
  WHERE t.is_active AND (_slug IS NULL OR t.slug = lower(btrim(_slug)))
  ORDER BY t.created_at LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'tenant_inactive'; END IF;

  -- A retry of an order already placed still gets its answer
  IF NOT EXISTS (SELECT 1 FROM public.orders WHERE client_request_id = _client_request_id) THEN
    IF jsonb_typeof(_items) = 'array' THEN
      SELECT COALESCE(sum(m.price * (e ->> 'quantity')::integer), 0) INTO _total
      FROM jsonb_array_elements(_items) e
      JOIN public.menu_items m ON m.id = (e ->> 'menu_item_id')::uuid AND m.tenant_id = _tenant;
    END IF;
    _block := public.public_order_block(_tenant, _total);
    IF _block IS NOT NULL THEN RAISE EXCEPTION '%', _block; END IF;
  END IF;
  RETURN public._place_order(_tenant, _table_name, _items, _client_request_id, NULL);
END $function$;