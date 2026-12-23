DO $$
DECLARE t public.tables; m record; selected uuid;
BEGIN
 IF public.allocate_service_fee(800,'[{"order_id":"ana","weight":5000},{"order_id":"bruno","weight":3000}]'::jsonb) <> '[{"order_id":"ana","fee_cents":500},{"order_id":"bruno","fee_cents":300}]'::jsonb THEN RAISE EXCEPTION 'Allocation must retain individual service fees'; END IF;
 IF public.allocate_service_fee(1,'[{"order_id":"a","weight":1},{"order_id":"b","weight":1}]'::jsonb) <> '[{"order_id":"a","fee_cents":1},{"order_id":"b","fee_cents":0}]'::jsonb THEN RAISE EXCEPTION 'Allocation must preserve the exact cent'; END IF;
 IF public.allocate_service_fee(0,'[{"order_id":"ana","weight":5000}]'::jsonb) <> '[{"order_id":"ana","fee_cents":0}]'::jsonb THEN RAISE EXCEPTION 'No received fee cannot become a payout'; END IF;
 FOR t IN SELECT * FROM public.tables LOOP
  FOR m IN SELECT user_id FROM public.tenant_members WHERE tenant_id=t.tenant_id AND role IN ('waiter','owner','manager') LOOP
   selected:=public.order_waiter_id(t.tenant_id,t.name,m.user_id);
   IF (SELECT count(*) FROM public.tables WHERE tenant_id=t.tenant_id AND name=t.name)=1 AND selected IS DISTINCT FROM m.user_id THEN RAISE EXCEPTION 'Each attending member must retain their own orders'; END IF;
  END LOOP;
 END LOOP;
END $$;