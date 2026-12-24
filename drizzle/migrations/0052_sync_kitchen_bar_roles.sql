CREATE OR REPLACE FUNCTION public.sync_tenant_member_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := COALESCE(NEW.user_id, OLD.user_id);
  _role text;
BEGIN
  SELECT CASE
    WHEN bool_or(r.role = 'admin') THEN 'manager'
    WHEN bool_or(r.role = 'caixa') THEN 'cashier'
    WHEN bool_or(r.role = 'garcom') THEN 'waiter'
    WHEN bool_or(r.role = 'cozinha') THEN 'kitchen'
    WHEN bool_or(r.role = 'bar') THEN 'bar'
  END INTO _role
  FROM public.user_roles r WHERE r.user_id = _uid;
  IF _role IS NOT NULL THEN
    UPDATE public.tenant_members SET role = _role
    WHERE user_id = _uid AND role <> 'owner' AND role <> _role;
  END IF;
  RETURN NULL;
END;
$$;