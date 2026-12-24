DO $$ DECLARE tid uuid; tab uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); tok uuid; n int; BEGIN
 BEGIN
 SELECT id INTO tid FROM public.tenants LIMIT 1;
 -- Mesa que já está em "Conta pedida": o chamado precisa chegar ao garçom mesmo assim
 INSERT INTO public.tables(id,tenant_id,name,status,capacity) VALUES(tab,tid,'Teste conta '||tab,'bill_requested',4);
 INSERT INTO public.table_guests(id,tenant_id,table_id,name,phone) VALUES(g,tid,tab,'Cliente A','11999999999') RETURNING session_token INTO tok;
 IF NOT public.guest_update_table(tok,tab,'bill_requested') THEN RAISE EXCEPTION 'Bill request refused'; END IF;
 SELECT count(*) INTO n FROM public.waiter_calls WHERE table_id=tab AND status='pending' AND reason='bill' AND guest_name='Cliente A' AND tenant_id=tid;
 IF n<>1 THEN RAISE EXCEPTION 'Bill request did not call the waiter (% calls)',n; END IF;
 PERFORM public.guest_update_table(tok,tab,'bill_requested');
 SELECT count(*) INTO n FROM public.waiter_calls WHERE table_id=tab AND status='pending';
 IF n<>1 THEN RAISE EXCEPTION 'Repeated bill request duplicated the call (% calls)',n; END IF;
 -- Depois de atendido, um novo pedido de conta chama de novo
 UPDATE public.waiter_calls SET status='resolved' WHERE table_id=tab;
 PERFORM public.guest_update_table(tok,tab,'bill_requested');
 SELECT count(*) INTO n FROM public.waiter_calls WHERE table_id=tab AND status='pending' AND reason='bill';
 IF n<>1 THEN RAISE EXCEPTION 'New bill request after answer did not call again'; END IF;
 -- Token de outra pessoa não chama
 IF public.guest_update_table(gen_random_uuid(),tab,'bill_requested') THEN RAISE EXCEPTION 'Unknown guest could request the bill'; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='Rollback fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
 RAISE NOTICE 'Bill request call passed';
END $$;
