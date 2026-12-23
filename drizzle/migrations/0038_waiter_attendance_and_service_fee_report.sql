ALTER TABLE public.orders ADD COLUMN served_by uuid REFERENCES public.profiles(id), ADD COLUMN service_fee_rate numeric NOT NULL DEFAULT 0;
CREATE INDEX orders_tenant_served_created ON public.orders(tenant_id,served_by,created_at);
CREATE INDEX orders_served_by ON public.orders(served_by);
CREATE FUNCTION public.capture_order_waiter() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.tables; uid uuid:=auth.uid();
BEGIN
 IF TG_OP='UPDATE' THEN NEW.served_by:=OLD.served_by; NEW.service_fee_rate:=OLD.service_fee_rate; RETURN NEW; END IF;
 NEW.served_by:=NULL; NEW.service_fee_rate:=0;
 IF (SELECT count(*) FROM public.tables WHERE tenant_id=NEW.tenant_id AND name=NEW.table_name)<>1 THEN RETURN NEW; END IF;
 SELECT * INTO t FROM public.tables WHERE tenant_id=NEW.tenant_id AND name=NEW.table_name;
 SELECT service_fee_percent INTO NEW.service_fee_rate FROM public.tenants WHERE id=NEW.tenant_id;
 IF uid IS NOT NULL AND EXISTS(SELECT 1 FROM public.tenant_members WHERE user_id=uid AND tenant_id=NEW.tenant_id AND role IN ('waiter','owner','manager')) THEN NEW.served_by:=uid;
 ELSIF EXISTS(SELECT 1 FROM public.tenant_members WHERE user_id=t.assigned_waiter_id AND tenant_id=NEW.tenant_id AND role IN ('waiter','owner','manager')) THEN NEW.served_by:=t.assigned_waiter_id; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.capture_order_waiter() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER capture_order_waiter BEFORE INSERT OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.capture_order_waiter();

ALTER TABLE public.mercadopago_payments ADD COLUMN service_fee_breakdown jsonb;
CREATE FUNCTION public.capture_payment_service_fee() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE fee bigint:=0; subtotal bigint:=0; g uuid; t public.tables;
BEGIN
 IF TG_OP='UPDATE' THEN NEW.service_fee_breakdown:=OLD.service_fee_breakdown; RETURN NEW; END IF;
 NEW.service_fee_breakdown:='[]'::jsonb;
 IF NEW.scope<>'order' OR NEW.kind<>'mesa' OR jsonb_typeof(NEW.payload->'orderIds')<>'array' THEN RETURN NEW; END IF;
 g:=NULLIF(NEW.payload->>'guestId','')::uuid;
 IF g IS NOT NULL THEN
   SELECT coalesce((x->>'fee_cents')::bigint,0) INTO fee FROM jsonb_array_elements(NEW.payload->'bill'->'guests') x WHERE x->>'id'=g::text;
 ELSE
   SELECT coalesce(sum(round(total*100)),0) INTO subtotal FROM public.orders WHERE tenant_id=NEW.tenant_id AND NEW.payload->'orderIds' ? id::text AND status<>'cancelado';
   fee:=greatest(NEW.amount_cents-subtotal,0);
 END IF;
 fee:=least(greatest(coalesce(fee,0),0),NEW.amount_cents);
 WITH items AS (
 SELECT oi.id,oi.order_id,oi.guest_id,round(oi.unit_price*oi.quantity*100)::bigint cents FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id WHERE o.tenant_id=NEW.tenant_id AND NEW.payload->'orderIds' ? o.id::text AND o.status<>'cancelado'),
 parts AS (
 SELECT i.*,CASE WHEN g IS NULL THEN i.cents
 WHEN EXISTS(SELECT 1 FROM public.order_item_splits s WHERE s.order_item_id=i.id) THEN
 CASE WHEN EXISTS(SELECT 1 FROM public.order_item_splits s WHERE s.order_item_id=i.id AND s.guest_id=g) THEN i.cents/(SELECT count(*) FROM public.order_item_splits s WHERE s.order_item_id=i.id)+CASE WHEN (SELECT count(*) FROM public.order_item_splits s WHERE s.order_item_id=i.id AND s.guest_id<=g)<=i.cents%(SELECT count(*) FROM public.order_item_splits s WHERE s.order_item_id=i.id) THEN 1 ELSE 0 END ELSE 0 END
 WHEN i.guest_id=g THEN i.cents
 WHEN i.guest_id IS NULL THEN i.cents/greatest(jsonb_array_length(NEW.payload->'bill'->'guests'),1)+CASE WHEN (SELECT count(*) FROM jsonb_array_elements(NEW.payload->'bill'->'guests') x WHERE x->>'id'<=g::text)<=i.cents%greatest(jsonb_array_length(NEW.payload->'bill'->'guests'),1) THEN 1 ELSE 0 END
 ELSE 0 END weight FROM items i),
 weights AS (SELECT order_id,sum(weight) weight FROM parts GROUP BY order_id HAVING sum(weight)>0),
 fractions AS (SELECT *,fee*weight::numeric/sum(weight) OVER() exact FROM weights),
 floors AS (SELECT *,floor(exact)::bigint base,row_number() OVER(ORDER BY exact-floor(exact) DESC,order_id) rank FROM fractions),
 final AS (SELECT order_id,base+CASE WHEN rank<=fee-sum(base) OVER() THEN 1 ELSE 0 END allocated FROM floors)
 SELECT coalesce(jsonb_agg(jsonb_build_object('order_id',order_id,'fee_cents',allocated) ORDER BY order_id),'[]'::jsonb) INTO NEW.service_fee_breakdown FROM final;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.capture_payment_service_fee() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER capture_payment_service_fee BEFORE INSERT OR UPDATE ON public.mercadopago_payments FOR EACH ROW EXECUTE FUNCTION public.capture_payment_service_fee();
CREATE INDEX mp_tenant_paid_at ON public.mercadopago_payments(tenant_id,paid_at) WHERE scope='order' AND status='paid';
CREATE INDEX cash_tenant_order_created ON public.cash_movements(tenant_id,order_id,created_at) WHERE type='sale';

CREATE FUNCTION public.get_waiter_report(_tenant_id uuid,_from timestamptz,_to timestamptz) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT(EXISTS(SELECT 1 FROM public.tenant_members WHERE user_id=auth.uid() AND tenant_id=_tenant_id AND role IN ('owner','manager')) OR public.has_role(auth.uid(),'owner')) THEN RAISE EXCEPTION 'Somente dono ou gerente deste estabelecimento pode consultar o relatório.'; END IF;
 IF _from IS NULL OR _to IS NULL OR _to<_from OR _to-_from>interval '366 days' THEN RAISE EXCEPTION 'Escolha um período válido de até um ano.'; END IF;
 RETURN (
 WITH attendance AS (
 SELECT o.served_by waiter_id,count(*) attendances,coalesce(sum((SELECT sum(quantity) FROM public.order_items WHERE order_id=o.id)),0) quantity,sum(round(o.total*100)) consumption_cents,sum(round(o.total*o.service_fee_rate)) expected_fee_cents
 FROM public.orders o WHERE o.tenant_id=_tenant_id AND o.status<>'cancelado' AND o.created_at BETWEEN _from AND _to GROUP BY o.served_by),
 online_receipts AS (
 SELECT o.served_by waiter_id,sum((x->>'fee_cents')::bigint) received_fee_cents FROM public.mercadopago_payments p CROSS JOIN LATERAL jsonb_array_elements(coalesce(p.service_fee_breakdown,'[]'::jsonb)) x JOIN public.orders o ON o.id=(x->>'order_id')::uuid AND o.tenant_id=p.tenant_id
 WHERE p.tenant_id=_tenant_id AND p.scope='order' AND p.status='paid' AND p.paid_at BETWEEN _from AND _to AND o.status<>'cancelado' GROUP BY o.served_by),
 cash_receipts AS (
 SELECT o.served_by waiter_id,sum(least(greatest(c.amount_cents-round(o.total*100),0),round(o.total*o.service_fee_rate))) received_fee_cents
 FROM (SELECT order_id,sum(round(amount*100)) amount_cents FROM public.cash_movements WHERE tenant_id=_tenant_id AND type='sale' AND payment_method IN ('dinheiro','credito','debito') AND created_at BETWEEN _from AND _to GROUP BY order_id) c JOIN public.orders o ON o.id=c.order_id AND o.tenant_id=_tenant_id
 WHERE o.status<>'cancelado' AND NOT EXISTS(SELECT 1 FROM public.mercadopago_payments p WHERE p.tenant_id=o.tenant_id AND p.status='paid' AND (p.order_id=o.id OR p.payload->'orderIds' ? o.id::text)) GROUP BY o.served_by),
 receipts AS (SELECT waiter_id,sum(received_fee_cents) received_fee_cents FROM (SELECT * FROM online_receipts UNION ALL SELECT * FROM cash_receipts) x GROUP BY waiter_id),
 ids AS (SELECT waiter_id FROM attendance UNION SELECT waiter_id FROM receipts),
 rows AS (SELECT i.waiter_id,coalesce(p.full_name,'Sem garçom identificado') name,coalesce(a.attendances,0) attendances,coalesce(a.quantity,0) quantity,coalesce(a.consumption_cents,0) consumption_cents,coalesce(a.expected_fee_cents,0) expected_fee_cents,coalesce(r.received_fee_cents,0) received_fee_cents FROM ids i LEFT JOIN attendance a ON a.waiter_id IS NOT DISTINCT FROM i.waiter_id LEFT JOIN receipts r ON r.waiter_id IS NOT DISTINCT FROM i.waiter_id LEFT JOIN public.profiles p ON p.id=i.waiter_id)
 SELECT coalesce(jsonb_agg(to_jsonb(rows) ORDER BY attendances DESC,consumption_cents DESC,name),'[]'::jsonb) FROM rows);
END $$;
REVOKE ALL ON FUNCTION public.get_waiter_report(uuid,timestamptz,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_waiter_report(uuid,timestamptz,timestamptz) TO authenticated,service_role;