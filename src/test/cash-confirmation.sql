DO $$ DECLARE tid uuid; actor uuid; tab uuid:=gen_random_uuid(); g1 uuid:=gen_random_uuid(); g2 uuid:=gen_random_uuid(); p1 uuid:=gen_random_uuid(); p2 uuid:=gen_random_uuid(); sess uuid; b jsonb; result jsonb; old_claim text:=current_setting('request.jwt.claim.sub',true); BEGIN
 BEGIN
 SELECT tenant_id,user_id INTO tid,actor FROM public.tenant_members WHERE role IN ('owner','manager','waiter','cashier') LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'Test requires a staff account'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 INSERT INTO public.tables(id,tenant_id,name,status,capacity) VALUES(tab,tid,'Teste dinheiro '||tab,'bill_requested',4) RETURNING bill_session_id INTO sess;
 INSERT INTO public.table_guests(id,tenant_id,table_id,name,phone) VALUES(g1,tid,tab,'Cliente A','11999999999'),(g2,tid,tab,'Cliente B','11999999999');
 b:=jsonb_build_object('table_id',tab,'total_cents',10000,'guests',jsonb_build_array(jsonb_build_object('id',g1,'name','Cliente A','subtotal_cents',5000,'fee_cents',0,'total_cents',5000),jsonb_build_object('id',g2,'name','Cliente B','subtotal_cents',5000,'fee_cents',0,'total_cents',5000)));
 INSERT INTO public.mercadopago_payments(id,tenant_id,scope,kind,method,amount_cents,payload) VALUES(p1,tid,'order','mesa','cash',5000,jsonb_build_object('tableId',tab,'sessionId',sess,'guestId',g1,'bill',b,'orderIds','[]'::jsonb)),(p2,tid,'order','mesa','cash',5000,jsonb_build_object('tableId',tab,'sessionId',sess,'guestId',g2,'bill',b,'orderIds','[]'::jsonb));
 BEGIN PERFORM public.confirm_guest_cash(p1,4999); RAISE EXCEPTION USING ERRCODE='ZX002',MESSAGE='Insufficient cash was accepted'; EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM<>'insufficient_cash' THEN RAISE; END IF; END;
 result:=public.confirm_guest_cash(p1,10000);
 IF result->>'change_cents'<>'5000' THEN RAISE EXCEPTION 'Wrong change'; END IF;
 IF (SELECT status FROM public.tables WHERE id=tab)='free' THEN RAISE EXCEPTION 'Other guest balance incorrectly closed'; END IF;
 PERFORM public.confirm_guest_cash(p1,20000);
 IF (SELECT payload->>'receivedCents' FROM public.mercadopago_payments WHERE id=p1)<>'10000' THEN RAISE EXCEPTION 'Duplicate confirmation changed receipt'; END IF;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 BEGIN PERFORM public.confirm_guest_cash(p2,5000); RAISE EXCEPTION USING ERRCODE='ZX002',MESSAGE='Unauthorized accepted'; EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM<>'not_allowed' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM public.confirm_guest_cash(p2,5000);
 IF (SELECT status FROM public.tables WHERE id=tab)<>'free' THEN RAISE EXCEPTION 'Fully paid table not released'; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='Rollback fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',coalesce(old_claim,''),true);
 RAISE NOTICE 'Cash confirmation passed: sufficient cash, change, partial balance, idempotency and authorization';
END $$;
