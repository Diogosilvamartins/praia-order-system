DROP POLICY "Allow public read tables" ON public.tables;
CREATE POLICY "Staff can read tables" ON public.tables FOR SELECT TO authenticated
  USING ((select public.is_staff()));

CREATE OR REPLACE FUNCTION public.get_table_public(_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('name', t.name, 'status', t.status, 'assigned_waiter_id', t.assigned_waiter_id)
  FROM public.tables t WHERE t.id = _id
$$;

CREATE OR REPLACE FUNCTION public.guest_update_table(_token uuid, _table_id uuid, _status text, _order_id uuid DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _status NOT IN ('occupied', 'bill_requested') THEN
    RETURN false;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.table_guests g
    WHERE g.session_token = _token AND g.table_id = _table_id
  ) THEN
    RETURN false;
  END IF;
  UPDATE public.tables t
  SET status = _status,
      current_order_id = CASE
        WHEN _status = 'occupied' AND _order_id IS NOT NULL
             AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = _order_id AND o.table_name = t.name)
        THEN _order_id ELSE t.current_order_id END
  WHERE t.id = _table_id;
  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_table_public(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.guest_update_table(uuid, uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_table_public(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_update_table(uuid, uuid, text, uuid) TO anon, authenticated, service_role;