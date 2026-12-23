-- Integration regression: all fixture rows are rolled back by the nested block.
DO $$
DECLARE t1 uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid(); desk uuid:=gen_random_uuid(); large_group uuid:=gen_random_uuid(); first_group uuid:=gen_random_uuid(); second_group uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); access_id uuid:=gen_random_uuid(); slug1 text:='waitlist-test-'||t1; result jsonb;
BEGIN
 BEGIN
  INSERT INTO public.tenants(id,name,slug) VALUES(t1,'Teste espera',slug1),(t2,'Outro teste','waitlist-test-'||t2);
  INSERT INTO public.tables(id,tenant_id,name,capacity,status) VALUES(desk,t1,'Teste 4',4,'occupied');
  INSERT INTO public.waitlist_entries(id,tenant_id,name,phone,party_size,client_request_id,created_at) VALUES
   (outsider,t2,'Outro grupo','11999999999',2,gen_random_uuid(),now()-interval '4 minutes'),
   (large_group,t1,'Grupo grande','11999999999',6,gen_random_uuid(),now()-interval '3 minutes'),
   (first_group,t1,'Primeiro compatível','11999999999',4,access_id,now()-interval '2 minutes'),
   (second_group,t1,'Segundo compatível','11999999999',2,gen_random_uuid(),now()-interval '1 minute');
  UPDATE public.tables SET status='free' WHERE id=desk;
  IF NOT EXISTS(SELECT 1 FROM public.waitlist_entries WHERE id=first_group AND status='called' AND notified_table_id=desk) THEN RAISE EXCEPTION 'Falha: primeiro grupo compatível não chamado'; END IF;
  IF EXISTS(SELECT 1 FROM public.waitlist_entries WHERE id IN (outsider,large_group,second_group) AND status<>'waiting') THEN RAISE EXCEPTION 'Falha: capacidade, fila ou isolamento'; END IF;
  UPDATE public.tables SET status='occupied' WHERE id=desk;
  UPDATE public.tables SET status='free' WHERE id=desk;
  IF EXISTS(SELECT 1 FROM public.waitlist_entries WHERE id=second_group AND status<>'waiting') THEN RAISE EXCEPTION 'Falha: dois chamados para mesma mesa'; END IF;
  result:=public.get_waitlist_entry(slug1,access_id);
  IF result->>'table_name'<>'Teste 4' OR result->>'status'<>'called' THEN RAISE EXCEPTION 'Falha: aviso privado'; END IF;
  IF public.get_waitlist_entry('waitlist-test-'||t2,access_id) IS NOT NULL OR public.get_waitlist_entry(slug1,gen_random_uuid()) IS NOT NULL THEN RAISE EXCEPTION 'Falha: acesso indevido'; END IF;
  IF result ? 'phone' OR result ? 'client_request_id' THEN RAISE EXCEPTION 'Falha: campos privados desnecessários'; END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='Fixtures rolled back';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
 RAISE NOTICE 'Waitlist integration passed: FIFO, capacity, tenant isolation, pending notice and private tracking';
END $$;
