DO $$ DECLARE tid uuid; o uuid:=gen_random_uuid(); pm text; BEGIN
 BEGIN
 SELECT id INTO tid FROM public.tenants LIMIT 1;
 INSERT INTO public.orders(id,tenant_id,table_name,status,total) VALUES(o,tid,'Teste pedido '||o,'novo',10);
 SELECT payment_method INTO pm FROM public.orders WHERE id=o;
 IF pm IS NOT NULL THEN RAISE EXCEPTION 'New order was born as paid (%)',pm; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='Rollback fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
 RAISE NOTICE 'New orders start unpaid';
END $$;
