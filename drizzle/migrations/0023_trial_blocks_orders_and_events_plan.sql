-- Free trial over and no plan activated yet (plan_tier is set only after a confirmed payment)
CREATE OR REPLACE FUNCTION public.tenant_trial_expired(_tenant_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT t.plan_tier IS NULL AND now() > COALESCE(t.trial_ends_at, t.created_at + interval '30 days')
    FROM public.tenants t WHERE t.id = _tenant_id
  ), false)
$$;
REVOKE EXECUTE ON FUNCTION public.tenant_trial_expired(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.tenant_trial_expired(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.public_order_block(_tenant_id uuid, _total numeric)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN public.tenant_trial_expired(_tenant_id) THEN 'trial_expired'
    WHEN NOT public.tenant_is_open(_tenant_id) THEN 'tenant_closed'
    WHEN _total IS NOT NULL AND _total < (SELECT t.min_order_amount FROM public.tenants t WHERE t.id = _tenant_id) THEN 'below_minimum'
  END
$function$;

CREATE OR REPLACE FUNCTION public._place_order(_tenant uuid, _table_name text, _items jsonb, _client_request_id uuid, _guest_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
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

  -- After the free trial, no new orders until a plan is activated
  IF public.tenant_trial_expired(_tenant) THEN RAISE EXCEPTION 'trial_expired'; END IF;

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

-- Events and promotions belong to the plans that include Instagram / promotion
CREATE POLICY "Plan includes promotion" ON public.establishment_events AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.feature_tenant_ids('instagram'))) WITH CHECK (tenant_id IN (SELECT public.feature_tenant_ids('instagram')));

CREATE OR REPLACE FUNCTION public.get_public_events(_tenant_id uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', e.id, 'title', e.title, 'description', e.description,
      'event_date', e.event_date, 'image_url', e.image_url)
    ORDER BY e.event_date NULLS LAST, e.created_at), '[]'::jsonb)
  FROM public.establishment_events e
  JOIN public.tenants t ON t.id = e.tenant_id AND t.is_active
  WHERE e.tenant_id = _tenant_id AND e.is_active
    AND public.tenant_has_feature(_tenant_id, 'instagram')
    AND (e.event_date IS NULL
      OR e.event_date >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'))
$function$;