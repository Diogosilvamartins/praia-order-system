-- All test data is rolled back, including notifications.
DO $$ DECLARE tid uuid:=gen_random_uuid(); desk uuid:=gen_random_uuid(); first_id uuid:=gen_random_uuid(); second_id uuid:=gen_random_uuid(); too_large uuid:=gen_random_uuid(); BEGIN
 BEGIN
 INSERT INTO public.tenants(id,name,slug) VALUES(tid,'Teste mesa livre','test-free-'||tid);
 INSERT INTO public.tables(id,tenant_id,name,capacity,status) VALUES(desk,tid,'Teste 4',4,'free');
 INSERT INTO public.waitlist_entries(id,tenant_id,name,phone,party_size,client_request_id) VALUES(too_large,tid,'Grupo grande','11999999999',6,gen_random_uuid());
 IF NOT EXISTS(SELECT 1 FROM public.waitlist_entries WHERE id=too_large AND status='waiting') THEN RAISE EXCEPTION 'Insufficient capacity accepted'; END IF;
 INSERT INTO public.waitlist_entries(id,tenant_id,name,phone,party_size,client_request_id) VALUES(first_id,tid,'Primeiro grupo','11999999999',4,gen_random_uuid());
 IF NOT EXISTS(SELECT 1 FROM public.waitlist_entries WHERE id=first_id AND status='called' AND notified_table_id=desk) THEN RAISE EXCEPTION 'Existing free table did not notify new entry'; END IF;
 INSERT INTO public.waitlist_entries(id,tenant_id,name,phone,party_size,client_request_id) VALUES(second_id,tid,'Segundo grupo','11999999999',4,gen_random_uuid());
 IF NOT EXISTS(SELECT 1 FROM public.waitlist_entries WHERE id=second_id AND status='waiting') THEN RAISE EXCEPTION 'Duplicate active table notice'; END IF;
 UPDATE public.waitlist_entries SET status='cancelled' WHERE id=first_id;
 IF NOT EXISTS(SELECT 1 FROM public.waitlist_entries WHERE id=second_id AND status='called' AND notified_table_id=desk) THEN RAISE EXCEPTION 'Cancellation failed to call next compatible group'; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='Rollback fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
 RAISE NOTICE 'PASS: existing free table, capacity, pending notice and next group'; END $$;
