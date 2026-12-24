DO $$ DECLARE def text; BEGIN SELECT pg_get_functiondef('public.reserve_guest_payment(uuid,uuid,text)'::regprocedure) INTO def; def:=replace(def, '_method NOT IN (''pix'',''card'')','_method NOT IN (''pix'',''card'',''cash'')'); EXECUTE def; END $$;
CREATE FUNCTION public.request_guest_cash(_table_id uuid,_token uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE p jsonb; BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.tables t JOIN public.tenants e ON e.id=t.tenant_id WHERE t.id=_table_id AND e.accepts_cash_or_pos) THEN RAISE EXCEPTION 'cash_disabled'; END IF;
 p:=public.reserve_guest_payment(_table_id,_token,'cash');
 UPDATE public.tables SET status='bill_requested' WHERE id=_table_id;
 RETURN (p->>'id')::uuid; END $$;
REVOKE ALL ON FUNCTION public.request_guest_cash(uuid,uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.request_guest_cash(uuid,uuid) TO anon,authenticated;
CREATE FUNCTION public.list_table_cash_requests(_table_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ DECLARE tid uuid; BEGIN
 SELECT tenant_id INTO tid FROM public.tables WHERE id=_table_id;
 IF NOT EXISTS(SELECT 1 FROM public.waitlist_staff_tenant_ids() s WHERE s=tid) THEN RAISE EXCEPTION 'not_allowed'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',g.name,'amount_cents',p.amount_cents,'status',p.status,'received_cents',p.payload->'receivedCents','change_cents',p.payload->'changeCents') ORDER BY p.created_at) FROM public.mercadopago_payments p JOIN public.tables t ON t.id=_table_id JOIN public.table_guests g ON g.id=(p.payload->>'guestId')::uuid WHERE p.tenant_id=tid AND p.method='cash' AND p.scope='order' AND p.payload->>'tableId'=t.id::text AND p.payload->>'sessionId'=t.bill_session_id::text AND p.status IN ('pending','paid')),'[]'::jsonb); END $$;
REVOKE ALL ON FUNCTION public.list_table_cash_requests(uuid) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.list_table_cash_requests(uuid) TO authenticated;
CREATE FUNCTION public.confirm_guest_cash(_charge_id uuid,_received_cents integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE p public.mercadopago_payments; tid uuid; tab uuid; b jsonb; BEGIN
 SELECT tenant_id,(payload->>'tableId')::uuid INTO tid,tab FROM public.mercadopago_payments WHERE id=_charge_id AND method='cash' AND scope='order';
 IF NOT EXISTS(SELECT 1 FROM public.waitlist_staff_tenant_ids() s WHERE s=tid) THEN RAISE EXCEPTION 'not_allowed'; END IF;
 PERFORM 1 FROM public.tables WHERE id=tab FOR UPDATE;
 SELECT * INTO p FROM public.mercadopago_payments WHERE id=_charge_id FOR UPDATE;
 IF p.status='paid' THEN RETURN jsonb_build_object('received_cents',p.payload->'receivedCents','change_cents',p.payload->'changeCents'); END IF;
 IF p.status<>'pending' OR p.payload->>'sessionId'<>(SELECT bill_session_id::text FROM public.tables WHERE id=tab) THEN RAISE EXCEPTION 'invalid_payment'; END IF;
 IF _received_cents IS NULL OR _received_cents<p.amount_cents THEN RAISE EXCEPTION 'insufficient_cash'; END IF;
 UPDATE public.mercadopago_payments SET status='paid',paid_at=now(),payload=payload||jsonb_build_object('receivedCents',_received_cents,'changeCents',_received_cents-p.amount_cents,'confirmedBy',auth.uid()) WHERE id=p.id;
 PERFORM public.settle_guest_bill(p.id);
 b:=public.table_bill_snapshot(tab);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(b->'guests') g WHERE (g->>'paid_cents')::bigint<(g->>'total_cents')::bigint) THEN
 UPDATE public.orders SET payment_method=CASE WHEN EXISTS(SELECT 1 FROM public.mercadopago_payments x WHERE x.payload->>'tableId'=tab::text AND x.payload->>'sessionId'=p.payload->>'sessionId' AND x.status='paid' AND x.method<>'cash') THEN 'mixed' ELSE 'dinheiro' END WHERE tenant_id=tid AND p.payload->'orderIds' ? id::text;
 UPDATE public.tables SET status='free',current_order_id=NULL,assigned_waiter_id=NULL WHERE id=tab;
 END IF;
 RETURN jsonb_build_object('received_cents',_received_cents,'change_cents',_received_cents-p.amount_cents); END $$;
REVOKE ALL ON FUNCTION public.confirm_guest_cash(uuid,integer) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.confirm_guest_cash(uuid,integer) TO authenticated;