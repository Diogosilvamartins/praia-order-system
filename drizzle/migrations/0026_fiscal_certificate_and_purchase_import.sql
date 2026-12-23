ALTER TABLE public.plans ADD COLUMN has_fiscal boolean NOT NULL DEFAULT false;
UPDATE public.plans SET has_fiscal = true WHERE id IN ('profissional', 'completo');

CREATE OR REPLACE FUNCTION public.tenant_has_feature(_tenant_id uuid, _feature text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE((
    SELECT CASE _feature WHEN 'ai' THEN p.has_ai WHEN 'instagram' THEN p.has_instagram WHEN 'stock' THEN p.has_stock WHEN 'fiscal' THEN p.has_fiscal ELSE false END
    FROM public.tenants t JOIN public.plans p ON p.id = COALESCE(t.plan_tier, 'completo')
    WHERE t.id = _tenant_id
  ), false)
$function$;

-- Certificado A1 por estabelecimento: só as funções do servidor leem (senha criptografada)
CREATE TABLE public.tenant_certificates (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  file_name text NOT NULL,
  password_encrypted text NOT NULL,
  subject_name text,
  valid_from timestamptz,
  valid_until timestamptz NOT NULL,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.tenant_certificates FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.tenant_certificates TO service_role;
ALTER TABLE public.tenant_certificates ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER tenant_certificates_updated_at BEFORE UPDATE ON public.tenant_certificates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE OR REPLACE FUNCTION public.get_certificate_status(_tenant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF _tenant_id IS NULL OR _tenant_id NOT IN (SELECT public.admin_tenant_ids()) THEN RAISE EXCEPTION 'not_allowed'; END IF;
  RETURN COALESCE((
    SELECT jsonb_build_object('configured', true, 'file_name', c.file_name, 'subject_name', c.subject_name,
      'valid_until', c.valid_until, 'updated_at', c.updated_at)
    FROM public.tenant_certificates c WHERE c.tenant_id = _tenant_id
  ), jsonb_build_object('configured', false));
END $function$;
REVOKE EXECUTE ON FUNCTION public.get_certificate_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_certificate_status(uuid) TO authenticated, service_role;

-- Entrada de uma compra inteira (XML de NF-e ou cupom): cria os insumos novos e lança cada entrada
CREATE OR REPLACE FUNCTION public.import_stock_purchase(_tenant_id uuid, _items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _item jsonb; _id uuid; _name text; _unit text; _qty numeric; _cost numeric;
  _created integer := 0; _updated integer := 0;
BEGIN
  IF _tenant_id IS NULL OR _tenant_id NOT IN (SELECT public.admin_tenant_ids()) THEN RAISE EXCEPTION 'not_allowed'; END IF;
  IF NOT public.tenant_has_feature(_tenant_id, 'stock') THEN RAISE EXCEPTION 'plan_required'; END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 OR jsonb_array_length(_items) > 300 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;
  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    _qty := (_item->>'quantity')::numeric;
    _cost := (_item->>'unit_cost')::numeric;
    IF _cost IS NULL THEN RAISE EXCEPTION 'invalid_unit_cost'; END IF;
    _id := NULLIF(_item->>'ingredient_id', '')::uuid;
    IF _id IS NULL THEN
      _name := left(btrim(COALESCE(_item->>'name', '')), 120);
      IF _name = '' THEN RAISE EXCEPTION 'invalid_name'; END IF;
      _unit := COALESCE(NULLIF(btrim(_item->>'unit'), ''), 'un');
      IF _unit NOT IN ('un', 'kg', 'g', 'L', 'ml', 'fatia', 'folha', 'pacote') THEN RAISE EXCEPTION 'invalid_unit'; END IF;
      -- Mesmo nome já cadastrado (ou repetido na própria nota) vira entrada no insumo existente
      SELECT i.id INTO _id FROM public.ingredients i
      WHERE i.tenant_id = _tenant_id AND lower(i.name) = lower(_name) ORDER BY i.created_at LIMIT 1;
      IF _id IS NULL THEN
        INSERT INTO public.ingredients (tenant_id, name, unit, cost_per_unit, stock_quantity, min_stock)
        VALUES (_tenant_id, _name, _unit, 0, 0, 0) RETURNING id INTO _id;
        _created := _created + 1;
      ELSE
        _updated := _updated + 1;
      END IF;
    ELSE
      IF NOT EXISTS (SELECT 1 FROM public.ingredients i WHERE i.id = _id AND i.tenant_id = _tenant_id) THEN
        RAISE EXCEPTION 'invalid_ingredient';
      END IF;
      _updated := _updated + 1;
    END IF;
    PERFORM public.register_stock_entry(_id, _qty, _cost, 'Importação NF-e / Cupom Fiscal');
  END LOOP;
  RETURN jsonb_build_object('created', _created, 'updated', _updated);
END $function$;
REVOKE EXECUTE ON FUNCTION public.import_stock_purchase(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_stock_purchase(uuid, jsonb) TO authenticated, service_role;