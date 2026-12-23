-- 1. tenants: novos campos
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS document text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS service_fee_percent numeric NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

UPDATE public.tenants t
SET slug = s.base || CASE WHEN s.rn > 1 THEN '-' || s.rn ELSE '' END
FROM (
  SELECT id, base, row_number() OVER (PARTITION BY base ORDER BY created_at) AS rn
  FROM (
    SELECT id, created_at,
      coalesce(nullif(trim(both '-' from regexp_replace(lower(translate(name,
        'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
        'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuuc')), '[^a-z0-9]+', '-', 'g')), ''), 'estabelecimento') AS base
    FROM public.tenants
  ) x
) s
WHERE s.id = t.id AND t.slug IS NULL;

ALTER TABLE public.tenants ALTER COLUMN slug SET NOT NULL;
ALTER TABLE public.tenants ADD CONSTRAINT tenants_slug_key UNIQUE (slug);

-- 2. tenant_members: função dentro do estabelecimento
ALTER TABLE public.tenant_members ADD COLUMN IF NOT EXISTS role text;

UPDATE public.tenant_members m
SET role = coalesce((
  SELECT CASE
    WHEN bool_or(r.role::text IN ('owner', 'admin')) THEN 'owner'
    WHEN bool_or(r.role::text = 'caixa') THEN 'cashier'
    WHEN bool_or(r.role::text = 'garcom') THEN 'waiter'
  END
  FROM public.user_roles r WHERE r.user_id = m.user_id
), 'waiter')
WHERE m.role IS NULL;

ALTER TABLE public.tenant_members
  ADD CONSTRAINT tenant_members_role_check CHECK (role IN ('owner', 'manager', 'waiter', 'kitchen', 'cashier'));
ALTER TABLE public.tenant_members ALTER COLUMN role SET NOT NULL;

CREATE OR REPLACE FUNCTION public.add_default_tenant_member()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tenant_members WHERE user_id = NEW.user_id)
     AND EXISTS (SELECT 1 FROM public.profiles WHERE id = NEW.user_id) THEN
    INSERT INTO public.tenant_members (tenant_id, user_id, role)
    VALUES (
      '38046034-28f1-43e4-b59e-e56d1573aece',
      NEW.user_id,
      CASE NEW.role::text
        WHEN 'owner' THEN 'owner'
        WHEN 'admin' THEN 'owner'
        WHEN 'caixa' THEN 'cashier'
        ELSE 'waiter'
      END
    )
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

-- 3. helper
CREATE OR REPLACE FUNCTION public.get_user_tenant_ids()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT t.id FROM public.tenants t
  WHERE EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role = 'owner')
  UNION
  SELECT m.tenant_id FROM public.tenant_members m WHERE m.user_id = auth.uid()
$function$;

REVOKE EXECUTE ON FUNCTION public.get_user_tenant_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_user_tenant_ids() TO authenticated, service_role;
COMMENT ON FUNCTION public.user_tenant_ids() IS 'DEPRECATED: replaced by get_user_tenant_ids()';

-- 4. tenant_id com ON DELETE CASCADE
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT conrelid::regclass AS tbl, conname
    FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace AND contype = 'f'
      AND confrelid = 'public.tenants'::regclass AND confdeltype <> 'c'
  LOOP
    EXECUTE format(
      'ALTER TABLE %s DROP CONSTRAINT %I, ADD CONSTRAINT %I FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE',
      r.tbl, r.conname, r.conname);
  END LOOP;
END $$;

-- 5. índice composto de pedidos
CREATE INDEX IF NOT EXISTS orders_tenant_status_created_idx
  ON public.orders (tenant_id, status, created_at DESC);

-- 6. isolamento por estabelecimento
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['menu_items','tables','table_guests','orders','order_items','order_item_splits',
                           'waiter_calls','ingredients','recipe_items','cash_sessions','cash_movements','payments']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "Tenant isolation" ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY "Tenant isolation" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated
         USING (tenant_id IN (SELECT public.get_user_tenant_ids()))
         WITH CHECK (tenant_id IN (SELECT public.get_user_tenant_ids()))', t);
  END LOOP;
END $$;