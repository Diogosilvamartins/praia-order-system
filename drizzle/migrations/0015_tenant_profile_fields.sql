ALTER TABLE public.tenants
  ADD COLUMN banner_url text,
  ADD COLUMN primary_color text,
  ADD COLUMN description text,
  ADD COLUMN legal_name text,
  ADD COLUMN zip_code text,
  ADD COLUMN address text,
  ADD COLUMN address_reference text,
  ADD COLUMN is_open boolean NOT NULL DEFAULT true,
  ADD COLUMN opening_hours jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN prep_time_minutes integer,
  ADD COLUMN min_order_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN pix_key text;

UPDATE public.tenants t SET pix_key = s.value
FROM public.app_settings s
WHERE s.tenant_id = t.id AND s.key = 'pix_key' AND btrim(s.value) <> '';

-- Owner or manager edits the establishment's own profile; only the listed fields, each validated
CREATE FUNCTION public.update_tenant_settings(_tenant_id uuid, _data jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _key text;
  _text_limits jsonb := '{"logo_url":500,"banner_url":500,"primary_color":7,"description":500,"legal_name":120,
    "document":18,"zip_code":9,"address":200,"address_reference":200,"pix_key":120}'::jsonb;
BEGIN
  IF _tenant_id IS NULL OR _tenant_id NOT IN (SELECT public.admin_tenant_ids()) THEN RAISE EXCEPTION 'not_allowed'; END IF;
  IF _data IS NULL OR jsonb_typeof(_data) <> 'object' THEN RAISE EXCEPTION 'invalid_data'; END IF;

  FOR _key IN SELECT jsonb_object_keys(_data) LOOP
    IF _text_limits ? _key THEN
      IF length(COALESCE(_data ->> _key, '')) > (_text_limits ->> _key)::int THEN RAISE EXCEPTION 'invalid_%', _key; END IF;
    ELSIF _key NOT IN ('is_open', 'opening_hours', 'prep_time_minutes', 'min_order_amount', 'service_fee_percent') THEN
      RAISE EXCEPTION 'unknown_field_%', _key;
    END IF;
  END LOOP;

  IF COALESCE(_data ->> 'primary_color', '') <> '' AND (_data ->> 'primary_color') !~ '^#[0-9a-fA-F]{6}$' THEN
    RAISE EXCEPTION 'invalid_primary_color';
  END IF;
  IF _data ? 'opening_hours' AND (jsonb_typeof(_data -> 'opening_hours') <> 'object' OR length((_data -> 'opening_hours')::text) > 2000) THEN
    RAISE EXCEPTION 'invalid_opening_hours';
  END IF;
  IF _data ? 'is_open' AND jsonb_typeof(_data -> 'is_open') <> 'boolean' THEN RAISE EXCEPTION 'invalid_is_open'; END IF;
  IF (_data ->> 'prep_time_minutes')::int NOT BETWEEN 0 AND 600 THEN RAISE EXCEPTION 'invalid_prep_time_minutes'; END IF;
  IF (_data ->> 'min_order_amount')::numeric NOT BETWEEN 0 AND 100000 THEN RAISE EXCEPTION 'invalid_min_order_amount'; END IF;
  IF (_data ->> 'service_fee_percent')::numeric NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'invalid_service_fee_percent'; END IF;

  UPDATE public.tenants SET
    logo_url = CASE WHEN _data ? 'logo_url' THEN NULLIF(btrim(_data ->> 'logo_url'), '') ELSE logo_url END,
    banner_url = CASE WHEN _data ? 'banner_url' THEN NULLIF(btrim(_data ->> 'banner_url'), '') ELSE banner_url END,
    primary_color = CASE WHEN _data ? 'primary_color' THEN NULLIF(btrim(_data ->> 'primary_color'), '') ELSE primary_color END,
    description = CASE WHEN _data ? 'description' THEN NULLIF(btrim(_data ->> 'description'), '') ELSE description END,
    legal_name = CASE WHEN _data ? 'legal_name' THEN NULLIF(btrim(_data ->> 'legal_name'), '') ELSE legal_name END,
    document = CASE WHEN _data ? 'document' THEN NULLIF(btrim(_data ->> 'document'), '') ELSE document END,
    zip_code = CASE WHEN _data ? 'zip_code' THEN NULLIF(btrim(_data ->> 'zip_code'), '') ELSE zip_code END,
    address = CASE WHEN _data ? 'address' THEN NULLIF(btrim(_data ->> 'address'), '') ELSE address END,
    address_reference = CASE WHEN _data ? 'address_reference' THEN NULLIF(btrim(_data ->> 'address_reference'), '') ELSE address_reference END,
    pix_key = CASE WHEN _data ? 'pix_key' THEN NULLIF(btrim(_data ->> 'pix_key'), '') ELSE pix_key END,
    is_open = CASE WHEN _data ? 'is_open' THEN (_data ->> 'is_open')::boolean ELSE is_open END,
    opening_hours = CASE WHEN _data ? 'opening_hours' THEN _data -> 'opening_hours' ELSE opening_hours END,
    prep_time_minutes = CASE WHEN _data ? 'prep_time_minutes' THEN (_data ->> 'prep_time_minutes')::int ELSE prep_time_minutes END,
    min_order_amount = CASE WHEN _data ? 'min_order_amount' THEN COALESCE((_data ->> 'min_order_amount')::numeric, 0) ELSE min_order_amount END,
    service_fee_percent = CASE WHEN _data ? 'service_fee_percent' THEN COALESCE((_data ->> 'service_fee_percent')::numeric, service_fee_percent) ELSE service_fee_percent END
  WHERE id = _tenant_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.update_tenant_settings(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_tenant_settings(uuid, jsonb) TO authenticated, service_role;