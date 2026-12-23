CREATE OR REPLACE FUNCTION public.table_bill_shares(_table_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
WITH t AS (SELECT t.*, tn.service_fee_percent FROM public.tables t JOIN public.tenants tn ON tn.id=t.tenant_id WHERE t.id=_table_id),
guests AS (SELECT g.id,g.name FROM public.table_guests g WHERE g.table_id=_table_id AND g.created_at>now()-interval '24 hours'),
items AS (SELECT oi.id,oi.order_id,oi.guest_id,round(oi.unit_price*oi.quantity*100)::bigint cents FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id JOIN t ON o.tenant_id=t.tenant_id AND o.table_name=t.name WHERE o.status<>'cancelado' AND o.created_at>now()-interval '24 hours' AND o.payment_method IS NULL),
recipients AS (SELECT i.*, g.id recipient FROM items i CROSS JOIN guests g WHERE EXISTS(SELECT 1 FROM public.order_item_splits s WHERE s.order_item_id=i.id AND s.guest_id=g.id) OR (NOT EXISTS(SELECT 1 FROM public.order_item_splits s WHERE s.order_item_id=i.id) AND (i.guest_id=g.id OR i.guest_id IS NULL))),
ranked AS (SELECT *, count(*) OVER(PARTITION BY id) n, row_number() OVER(PARTITION BY id ORDER BY recipient) r FROM recipients),
parts AS (SELECT *, cents/n + CASE WHEN r<=cents%n THEN 1 ELSE 0 END part FROM ranked),
subtotals AS (SELECT g.id,g.name,coalesce(sum(p.part),0)::bigint subtotal FROM guests g LEFT JOIN parts p ON p.recipient=g.id GROUP BY g.id,g.name),
fee AS (SELECT round(coalesce(sum(cents),0)*(SELECT service_fee_percent FROM t)/100)::bigint total FROM items),
fee_parts AS (SELECT s.*, CASE WHEN sum(subtotal) OVER()>0 THEN floor((SELECT total FROM fee)*subtotal::numeric/sum(subtotal) OVER())::bigint ELSE 0 END base_fee FROM subtotals s),
final AS (SELECT *, base_fee+CASE WHEN subtotal>0 AND row_number() OVER(ORDER BY (subtotal>0) DESC,id)<= (SELECT total FROM fee)-sum(base_fee) OVER() THEN 1 ELSE 0 END fee_cents FROM fee_parts),
charges AS (SELECT p.* FROM public.mercadopago_payments p WHERE p.scope='order' AND p.kind='mesa' AND p.payload->>'tableId'=_table_id::text AND p.payload ? 'guestId' AND p.status IN ('pending','paid'))
SELECT jsonb_build_object('table_id',_table_id,'total_cents',coalesce((SELECT sum(subtotal+fee_cents) FROM final),0),'guests',coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'subtotal_cents',f.subtotal,'fee_cents',f.fee_cents,'total_cents',f.subtotal+f.fee_cents,'paid_cents',coalesce((SELECT sum(c.amount_cents) FROM charges c WHERE c.payload->>'guestId'=f.id::text AND c.status='paid'),0),'pending',EXISTS(SELECT 1 FROM charges c WHERE c.payload->>'guestId'=f.id::text AND c.status='pending')) ORDER BY f.id) FROM final f),'[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.table_bill_shares(uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.table_bill_shares(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.get_table_bill(_table_id uuid,_token uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM public.table_guests WHERE table_id=_table_id AND session_token=_token AND created_at>now()-interval '24 hours') AND NOT EXISTS(SELECT 1 FROM public.tables WHERE id=_table_id AND tenant_id IN(SELECT public.get_user_tenant_ids())) THEN RAISE EXCEPTION 'not_allowed'; END IF;
RETURN public.table_bill_shares(_table_id); END $$;
REVOKE ALL ON FUNCTION public.get_table_bill(uuid,uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.get_table_bill(uuid,uuid) TO anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.guest_set_item_shares(_token uuid,_table_id uuid,_item_id uuid,_guests uuid[],_mode text DEFAULT 'item') RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.tables; i record;
BEGIN
SELECT * INTO t FROM public.tables WHERE id=_table_id FOR UPDATE;
IF NOT FOUND OR t.status='free' OR NOT EXISTS(SELECT 1 FROM public.table_guests WHERE table_id=t.id AND session_token=_token AND created_at>now()-interval '24 hours') THEN RAISE EXCEPTION 'not_allowed'; END IF;
IF _mode NOT IN ('item','equal','own') OR (_mode='item' AND (coalesce(array_length(_guests,1),0)=0 OR array_length(_guests,1)>50)) THEN RAISE EXCEPTION 'invalid_shares'; END IF;
IF EXISTS(SELECT 1 FROM unnest(_guests) gid WHERE NOT EXISTS(SELECT 1 FROM public.table_guests WHERE id=gid AND table_id=t.id AND created_at>now()-interval '24 hours')) THEN RAISE EXCEPTION 'invalid_guest'; END IF;
IF EXISTS(SELECT 1 FROM public.mercadopago_payments p WHERE p.scope='order' AND p.kind='mesa' AND p.status IN ('paid','pending') AND (p.payload->>'tableId'=t.id::text OR EXISTS(SELECT 1 FROM public.orders o WHERE o.tenant_id=t.tenant_id AND o.table_name=t.name AND o.created_at>now()-interval '24 hours' AND p.payload->'orderIds' ? o.id::text))) THEN RAISE EXCEPTION 'bill_locked'; END IF;
FOR i IN SELECT oi.id,oi.guest_id FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id WHERE o.tenant_id=t.tenant_id AND o.table_name=t.name AND o.created_at>now()-interval '24 hours' AND o.status<>'cancelado' AND o.payment_method IS NULL AND (_mode<>'item' OR oi.id=_item_id) LOOP
DELETE FROM public.order_item_splits WHERE order_item_id=i.id;
IF _mode='equal' THEN INSERT INTO public.order_item_splits(order_item_id,guest_id,tenant_id) SELECT i.id,g.id,t.tenant_id FROM public.table_guests g WHERE g.table_id=t.id AND g.created_at>now()-interval '24 hours';
ELSIF _mode='item' THEN INSERT INTO public.order_item_splits(order_item_id,guest_id,tenant_id) SELECT i.id,gid,t.tenant_id FROM (SELECT DISTINCT unnest(_guests) gid) s;
END IF;
END LOOP;
RETURN true; END $$;
REVOKE ALL ON FUNCTION public.guest_set_item_shares(uuid,uuid,uuid,uuid[],text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.guest_set_item_shares(uuid,uuid,uuid,uuid[],text) TO anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.guest_toggle_split(_token uuid,_table_id uuid,_order_item_id uuid,_guest_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE ids uuid[]; owner_id uuid; BEGIN
SELECT guest_id INTO owner_id FROM public.order_items WHERE id=_order_item_id;
SELECT array_agg(guest_id ORDER BY guest_id) INTO ids FROM public.order_item_splits WHERE order_item_id=_order_item_id;
ids:=coalesce(ids,ARRAY[owner_id]);
IF _guest_id=ANY(ids) THEN ids:=array_remove(ids,_guest_id); ELSE ids:=array_append(ids,_guest_id); END IF;
IF coalesce(array_length(ids,1),0)=0 THEN ids:=ARRAY[owner_id]; END IF;
RETURN public.guest_set_item_shares(_token,_table_id,_order_item_id,ids,'item'); END $$;
CREATE OR REPLACE FUNCTION public.reserve_guest_payment(_table_id uuid,_token uuid,_method text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.tables; g public.table_guests; b jsonb; share jsonb; p public.mercadopago_payments; ids jsonb;
BEGIN
SELECT * INTO t FROM public.tables WHERE id=_table_id FOR UPDATE;
SELECT * INTO g FROM public.table_guests WHERE table_id=_table_id AND session_token=_token AND created_at>now()-interval '24 hours';
IF t.id IS NULL OR g.id IS NULL OR t.status='free' OR _method NOT IN ('pix','card') THEN RAISE EXCEPTION 'not_allowed'; END IF;
SELECT * INTO p FROM public.mercadopago_payments WHERE scope='order' AND kind='mesa' AND payload->>'tableId'=t.id::text AND payload->>'guestId'=g.id::text AND status IN ('pending','paid') ORDER BY created_at DESC LIMIT 1;
IF FOUND THEN IF p.status='paid' THEN RAISE EXCEPTION 'share_already_paid'; END IF; IF p.method<>_method THEN RAISE EXCEPTION 'payment_in_progress'; END IF; RETURN to_jsonb(p); END IF;
IF EXISTS(SELECT 1 FROM public.mercadopago_payments x JOIN public.orders o ON x.payload->'orderIds' ? o.id::text WHERE x.scope='order' AND x.kind='mesa' AND NOT(x.payload ? 'guestId') AND x.status IN ('pending','paid') AND o.tenant_id=t.tenant_id AND o.table_name=t.name AND o.created_at>now()-interval '24 hours') THEN RAISE EXCEPTION 'payment_in_progress'; END IF;
b:=public.table_bill_shares(t.id);
SELECT value INTO share FROM jsonb_array_elements(b->'guests') WHERE value->>'id'=g.id::text;
IF coalesce((share->>'total_cents')::integer,0)<=0 THEN RAISE EXCEPTION 'no_items'; END IF;
SELECT jsonb_agg(id) INTO ids FROM public.orders WHERE tenant_id=t.tenant_id AND table_name=t.name AND created_at>now()-interval '24 hours' AND status<>'cancelado' AND payment_method IS NULL;
INSERT INTO public.mercadopago_payments(tenant_id,scope,kind,method,amount_cents,payload) VALUES(t.tenant_id,'order','mesa',_method,(share->>'total_cents')::integer,jsonb_build_object('tableId',t.id,'guestId',g.id,'orderIds',ids,'bill',b)) RETURNING * INTO p;
RETURN to_jsonb(p); END $$;
REVOKE ALL ON FUNCTION public.reserve_guest_payment(uuid,uuid,text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.reserve_guest_payment(uuid,uuid,text) TO service_role;
CREATE INDEX IF NOT EXISTS mercadopago_guest_bill_idx ON public.mercadopago_payments(tenant_id,(payload->>'tableId'),(payload->>'guestId')) WHERE scope='order' AND kind='mesa';