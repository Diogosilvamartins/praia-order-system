ALTER TABLE public.waiter_calls
  ADD COLUMN IF NOT EXISTS reason text NOT NULL DEFAULT 'call'
  CHECK (reason IN ('call', 'bill'));

CREATE OR REPLACE FUNCTION public.guest_update_table(_token uuid, _table_id uuid, _status text, _order_id uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _g record;
  _t record;
BEGIN
  IF _status NOT IN ('occupied', 'bill_requested') THEN
    RETURN false;
  END IF;
  SELECT g.id, g.name INTO _g FROM public.table_guests g
  WHERE g.session_token = _token AND g.table_id = _table_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  UPDATE public.tables t
  SET status = _status,
      current_order_id = CASE
        WHEN _status = 'occupied' AND _order_id IS NOT NULL
             AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = _order_id AND o.table_name = t.name)
        THEN _order_id ELSE t.current_order_id END
  WHERE t.id = _table_id
  RETURNING t.id, t.name, t.tenant_id, t.assigned_waiter_id INTO _t;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Pedir a conta também chama o garçom, mesmo com a mesa já em "Conta pedida"
  IF _status = 'bill_requested' AND NOT EXISTS (
    SELECT 1 FROM public.waiter_calls c
    WHERE c.table_id = _t.id AND c.status = 'pending' AND c.reason = 'bill'
  ) THEN
    UPDATE public.waiter_calls c
    SET status = 'resolved', resolved_at = now()
    WHERE c.table_id = _t.id AND c.status = 'pending';
    INSERT INTO public.waiter_calls (table_id, table_name, guest_id, guest_name, assigned_waiter_id, tenant_id, status, reason)
    VALUES (_t.id, _t.name, _g.id, _g.name, _t.assigned_waiter_id, _t.tenant_id, 'pending', 'bill');
  END IF;
  RETURN true;
END;
$function$;