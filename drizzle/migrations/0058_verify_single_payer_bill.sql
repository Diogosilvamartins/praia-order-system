DO $$ DECLARE tid uuid; actor uuid; tab uuid:=gen_random_uuid(); qr uuid; ana uuid; bia uuid; ana2 uuid; tok_a uuid; tok_b uuid; o uuid:=gen_random_uuid(); i_a uuid:=gen_random_uuid(); i_b uuid:=gen_random_uuid(); mi uuid; r jsonb; old_claim text:=current_setting('request.jwt.claim.sub',true); BEGIN
 BEGIN
 SELECT tenant_id,user_id INTO tid,actor FROM public.tenant_members WHERE role IN ('owner','manager','waiter','cashier') LIMIT 1;
 SELECT id INTO mi FROM public.menu_items WHERE tenant_id=tid LIMIT 1;
 UPDATE public.tenants SET service_fee_percent=0 WHERE id=tid;
 INSERT INTO public.tables(id,tenant_id,name,status,capacity) VALUES(tab,tid,'Teste rateio '||tab,'occupied',4) RETURNING qr_token INTO qr;
 r:=public.guest_join(tab,'Ana','(11) 90000-0001'); ana:=(r->>'id')::uuid; tok_a:=(r->>'session_token')::uuid;
 r:=public.guest_join(tab,'Bia','11900000002'); bia:=(r->>'id')::uuid; tok_b:=(r->>'session_token')::uuid;
 r:=public.guest_join(tab,' ana ','11900000001'); ana2:=(r->>'id')::uuid;
 IF ana2<>ana THEN RAISE EXCEPTION 'Same person joined twice was duplicated'; END IF;
 INSERT INTO public.orders(id,tenant_id,table_name,status,total,payment_method) VALUES(o,tid,'Teste rateio '||tab,'novo',50,NULL); -- NULL = ainda não pago
 INSERT INTO public.order_items(id,order_id,menu_item_id,quantity,unit_price,guest_id,tenant_id) VALUES(i_a,o,mi,1,30,ana,tid),(i_b,o,mi,1,20,bia,tid);
 r:=public.get_table_bill(tab,tok_a);
 IF jsonb_array_length(r->'guests')<>1 OR r->'guests'->0->>'id'<>ana::text OR jsonb_array_length(r->'items')<>1 OR r->'items'->0->>'id'<>i_a::text OR r->>'total_cents'<>'3000' THEN RAISE EXCEPTION 'Guest bill leaked or missed items: %',r; END IF;
 r:=public.get_qr_orders(qr,tok_b);
 IF jsonb_array_length(r->0->'order_items')<>1 OR r->0->'order_items'->0->>'id'<>i_b::text OR (r->0->>'total')::numeric<>20 THEN RAISE EXCEPTION 'Guest orders leaked: %',r; END IF;
 IF jsonb_array_length(public.get_qr_orders(qr,NULL))<>0 THEN RAISE EXCEPTION 'Orders visible without guest access'; END IF;
 IF has_function_privilege('anon','public.guest_set_item_shares(uuid,uuid,uuid,uuid[],text)','EXECUTE') OR has_function_privilege('anon','public.guest_toggle_split(uuid,uuid,uuid,uuid)','EXECUTE') OR has_function_privilege('anon','public.staff_set_item_shares(uuid,uuid,jsonb,text)','EXECUTE') THEN RAISE EXCEPTION 'Guest can still change the split'; END IF;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 BEGIN PERFORM public.staff_set_item_shares(tab,i_a,jsonb_build_array(jsonb_build_object('guest_id',bia)),'item'); RAISE EXCEPTION USING ERRCODE='ZX002',MESSAGE='Outsider changed split'; EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM<>'not_allowed' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 BEGIN PERFORM public.staff_set_item_shares(tab,i_a,jsonb_build_array(jsonb_build_object('guest_id',ana,'amount_cents',1000),jsonb_build_object('guest_id',bia,'amount_cents',1500)),'item'); RAISE EXCEPTION USING ERRCODE='ZX002',MESSAGE='Amounts below item total accepted'; EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM<>'invalid_amounts' THEN RAISE; END IF; END;
 PERFORM public.staff_set_item_shares(tab,i_a,jsonb_build_array(jsonb_build_object('guest_id',ana,'amount_cents',1000),jsonb_build_object('guest_id',bia)),'item');
 r:=public.get_table_bill(tab,NULL);
 IF (SELECT value->>'total_cents' FROM jsonb_array_elements(r->'guests') WHERE value->>'id'=ana::text)<>'1000' OR (SELECT value->>'total_cents' FROM jsonb_array_elements(r->'guests') WHERE value->>'id'=bia::text)<>'4000' OR jsonb_array_length(r->'items')<>2 THEN RAISE EXCEPTION 'Fixed amount split wrong: %',r; END IF;
 PERFORM public.staff_set_item_shares(tab,NULL,'[]'::jsonb,'own');
 IF (SELECT value->>'total_cents' FROM jsonb_array_elements(public.get_table_bill(tab,NULL)->'guests') WHERE value->>'id'=ana::text)<>'3000' THEN RAISE EXCEPTION 'Reset to own consumption failed'; END IF;
 PERFORM public.staff_assign_entire_bill(tab,bia);
 r:=public.get_table_bill(tab,tok_b);
 IF r->>'total_cents'<>'5000' OR jsonb_array_length(r->'items')<>2 THEN RAISE EXCEPTION 'Single payer did not receive whole bill: %',r; END IF;
 r:=public.get_table_bill(tab,tok_a);
 IF r->>'total_cents'<>'0' OR jsonb_array_length(r->'items')<>0 THEN RAISE EXCEPTION 'Other guest still charged: %',r; END IF;
 IF has_function_privilege('anon','public.staff_assign_entire_bill(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous guest can assign entire bill'; END IF;
 BEGIN PERFORM public.staff_assign_entire_bill(tab,gen_random_uuid()); RAISE EXCEPTION USING ERRCODE='ZX002',MESSAGE='Invalid payer accepted'; EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM<>'invalid_guest' THEN RAISE; END IF; END;
 RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='Rollback fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',coalesce(old_claim,''),true);
 RAISE NOTICE 'Guest bill privacy and staff split passed';
END $$;
