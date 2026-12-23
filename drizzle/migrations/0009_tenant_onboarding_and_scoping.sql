-- Users who share an establishment with the caller
CREATE FUNCTION public.tenant_peer_user_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.user_id FROM public.tenant_members m
  WHERE m.tenant_id IN (SELECT public.get_user_tenant_ids())
$$;
REVOKE EXECUTE ON FUNCTION public.tenant_peer_user_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tenant_peer_user_ids() TO authenticated, service_role;

-- user_roles: admins act only on people of their own establishments
DROP POLICY "Admins can read all roles" ON public.user_roles;
DROP POLICY "Users can read own roles" ON public.user_roles;
DROP POLICY "Admins can insert roles" ON public.user_roles;
DROP POLICY "Admins can delete roles" ON public.user_roles;

CREATE POLICY "Read own or tenant roles" ON public.user_roles FOR SELECT TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
      AND user_id IN (SELECT public.tenant_peer_user_ids()))
);
CREATE POLICY "Admins insert tenant roles" ON public.user_roles FOR INSERT TO authenticated
WITH CHECK (
  (SELECT public.has_role((SELECT auth.uid()), 'owner'::public.app_role))
  OR ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
      AND role <> 'owner'::public.app_role
      AND user_id IN (SELECT public.tenant_peer_user_ids()))
);
CREATE POLICY "Admins delete tenant roles" ON public.user_roles FOR DELETE TO authenticated
USING (
  (SELECT public.has_role((SELECT auth.uid()), 'owner'::public.app_role))
  OR ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
      AND NOT public.has_role(user_id, 'owner'::public.app_role)
      AND user_id IN (SELECT public.tenant_peer_user_ids()))
);

-- profiles: same rule
DROP POLICY "Admins can read all profiles" ON public.profiles;
DROP POLICY "Users can read own profile" ON public.profiles;
CREATE POLICY "Read own or tenant profiles" ON public.profiles FOR SELECT TO authenticated
USING (
  id = (SELECT auth.uid())
  OR ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
      AND id IN (SELECT public.tenant_peer_user_ids()))
);

-- Staff no longer fall into the first establishment by default
DROP TRIGGER trg_add_default_tenant_member ON public.user_roles;
DROP FUNCTION public.add_default_tenant_member();

-- The establishment function follows the app role (owners are never changed)
CREATE FUNCTION public.sync_tenant_member_role() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := COALESCE(NEW.user_id, OLD.user_id);
  _role text;
BEGIN
  SELECT CASE
    WHEN bool_or(r.role = 'admin') THEN 'manager'
    WHEN bool_or(r.role = 'caixa') THEN 'cashier'
    WHEN bool_or(r.role = 'garcom') THEN 'waiter'
  END INTO _role
  FROM public.user_roles r WHERE r.user_id = _uid;
  IF _role IS NOT NULL THEN
    UPDATE public.tenant_members SET role = _role
    WHERE user_id = _uid AND role <> 'owner' AND role <> _role;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_sync_tenant_member_role AFTER INSERT OR DELETE ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.sync_tenant_member_role();

-- Settings per establishment
ALTER TABLE public.app_settings
  ADD COLUMN tenant_id uuid NOT NULL DEFAULT '38046034-28f1-43e4-b59e-e56d1573aece'
  REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE public.app_settings DROP CONSTRAINT app_settings_key_key;
ALTER TABLE public.app_settings ADD CONSTRAINT app_settings_tenant_key_key UNIQUE (tenant_id, key);
CREATE INDEX app_settings_key_idx ON public.app_settings (key);
CREATE POLICY "Tenant isolation" ON public.app_settings AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.get_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.get_user_tenant_ids()));

-- Child rows inherit the establishment of their parent
CREATE FUNCTION public.set_tenant_from_parent() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _parent_id uuid := (to_jsonb(NEW) ->> TG_ARGV[1])::uuid;
  _tenant uuid;
BEGIN
  IF _parent_id IS NOT NULL THEN
    EXECUTE format('SELECT tenant_id FROM public.%I WHERE id = $1', TG_ARGV[0]) INTO _tenant USING _parent_id;
    IF _tenant IS NOT NULL THEN NEW.tenant_id := _tenant; END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_tenant_from_parent BEFORE INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.set_tenant_from_parent('orders', 'order_id');
CREATE TRIGGER trg_tenant_from_parent BEFORE INSERT ON public.order_item_splits
  FOR EACH ROW EXECUTE FUNCTION public.set_tenant_from_parent('order_items', 'order_item_id');
CREATE TRIGGER trg_tenant_from_parent BEFORE INSERT ON public.recipe_items
  FOR EACH ROW EXECUTE FUNCTION public.set_tenant_from_parent('menu_items', 'menu_item_id');
CREATE TRIGGER trg_tenant_from_parent BEFORE INSERT ON public.cash_movements
  FOR EACH ROW EXECUTE FUNCTION public.set_tenant_from_parent('cash_sessions', 'session_id');
CREATE TRIGGER trg_tenant_from_parent BEFORE INSERT ON public.waiter_calls
  FOR EACH ROW EXECUTE FUNCTION public.set_tenant_from_parent('tables', 'table_id');
CREATE TRIGGER trg_tenant_from_parent BEFORE INSERT ON public.table_guests
  FOR EACH ROW EXECUTE FUNCTION public.set_tenant_from_parent('tables', 'table_id');
CREATE TRIGGER trg_tenant_from_parent BEFORE INSERT ON public.menu_items
  FOR EACH ROW EXECUTE FUNCTION public.set_tenant_from_parent('categories', 'category_id');

-- Public table lookup also tells which establishment the table belongs to
CREATE OR REPLACE FUNCTION public.get_table_public(_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT jsonb_build_object('name', t.name, 'status', t.status, 'assigned_waiter_id', t.assigned_waiter_id, 'tenant_id', t.tenant_id)
  FROM public.tables t WHERE t.id = _id
$function$;

-- Onboarding: establishment + owner membership in one transaction
CREATE FUNCTION public.create_tenant_with_owner(_name text, _slug text, _service_fee_percent numeric DEFAULT 10)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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

  INSERT INTO public.categories (tenant_id, name, emoji, preparation_area, sort_order)
  VALUES
    (_tenant, 'Bebidas', '🥤', 'balcao', 1),
    (_tenant, 'Petiscos', '🍤', 'cozinha', 2),
    (_tenant, 'Pratos', '🍽️', 'cozinha', 3),
    (_tenant, 'Sobremesas', '🍨', 'balcao', 4);

  RETURN _tenant;
END $$;
REVOKE EXECUTE ON FUNCTION public.create_tenant_with_owner(text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_tenant_with_owner(text, text, numeric) TO authenticated, service_role;