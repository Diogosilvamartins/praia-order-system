CREATE OR REPLACE FUNCTION public.staff_assign_entire_bill(_table_id uuid, _guest_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public AS $$
DECLARE t public.tables; i record;
BEGIN
 SELECT * INTO t FROM public.tables WHERE id=_table_id FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'owner') OR EXISTS(SELECT 1 FROM public.tenant_members tm WHERE tm.tenant_id=t.tenant_id AND tm.user_id=auth.uid() AND tm.role IN ('owner','manager','waiter','cashier'))) THEN RAISE EXCEPTION 'not_allowed'; END IF;
 IF public.table_bill_locked(t.id) THEN RAISE EXCEPTION 'bill_locked'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.table_guests g WHERE g.id=_guest_id AND g.table_id=t.id AND g.canonical_guest_id IS NULL AND g.created_at>coalesce(t.bill_started_at,now()-interval '24 hours')) THEN RAISE EXCEPTION 'invalid_guest'; END IF;
 FOR i IN SELECT oi.id FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id WHERE o.tenant_id=t.tenant_id AND o.table_name=t.name AND o.created_at>coalesce(t.bill_started_at,now()-interval '24 hours') AND o.status<>'cancelado' AND o.payment_method IS NULL LOOP
  PERFORM public.staff_set_item_shares(t.id,i.id,jsonb_build_array(jsonb_build_object('guest_id',_guest_id,'amount_cents',NULL)),'item');
 END LOOP;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.staff_assign_entire_bill(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_assign_entire_bill(uuid,uuid) TO authenticated, service_role;