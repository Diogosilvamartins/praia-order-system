CREATE FUNCTION public.order_waiter_id(_tenant_id uuid,_table_name text,_actor uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH t AS (SELECT assigned_waiter_id FROM public.tables WHERE tenant_id=_tenant_id AND name=_table_name), candidates AS (SELECT _actor id,1 priority WHERE _actor IS NOT NULL UNION ALL SELECT assigned_waiter_id,2 FROM t)
 SELECT c.id FROM candidates c WHERE (SELECT count(*) FROM t)=1 AND EXISTS(SELECT 1 FROM public.tenant_members m WHERE m.tenant_id=_tenant_id AND m.user_id=c.id AND m.role IN ('waiter','owner','manager')) ORDER BY priority LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.order_waiter_id(uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.order_waiter_id(uuid,text,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.capture_order_waiter() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP='UPDATE' THEN NEW.served_by:=OLD.served_by; NEW.service_fee_rate:=OLD.service_fee_rate; RETURN NEW; END IF;
 NEW.served_by:=public.order_waiter_id(NEW.tenant_id,NEW.table_name,auth.uid()); NEW.service_fee_rate:=0;
 IF (SELECT count(*) FROM public.tables WHERE tenant_id=NEW.tenant_id AND name=NEW.table_name)=1 THEN SELECT service_fee_percent INTO NEW.service_fee_rate FROM public.tenants WHERE id=NEW.tenant_id; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION public.allocate_service_fee(_fee bigint,_weights jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 WITH weights AS (SELECT x->>'order_id' order_id,(x->>'weight')::numeric weight FROM jsonb_array_elements(_weights) x WHERE (x->>'weight')::numeric>0),
 fractions AS (SELECT *,greatest(_fee,0)*weight/sum(weight) OVER() exact FROM weights),
 floors AS (SELECT *,floor(exact)::bigint base,row_number() OVER(ORDER BY exact-floor(exact) DESC,order_id) rank FROM fractions),
 final AS (SELECT order_id,base+CASE WHEN rank<=greatest(_fee,0)-sum(base) OVER() THEN 1 ELSE 0 END allocated FROM floors)
 SELECT coalesce(jsonb_agg(jsonb_build_object('order_id',order_id,'fee_cents',allocated) ORDER BY order_id),'[]'::jsonb) FROM final
$$;
REVOKE ALL ON FUNCTION public.allocate_service_fee(bigint,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_service_fee(bigint,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.capture_payment_service_fee() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE fee bigint:=0; subtotal bigint:=0; g uuid; weights_json jsonb;
BEGIN
 IF TG_OP='UPDATE' THEN NEW.service_fee_breakdown:=OLD.service_fee_breakdown; RETURN NEW; END IF;
 NEW.service_fee_breakdown:='[]'::jsonb;
 IF NEW.scope<>'order' OR NEW.kind<>'mesa' OR jsonb_typeof(NEW.payload->'orderIds') IS DISTINCT FROM 'array' THEN RETURN NEW; END IF;
 g:=NULLIF(NEW.payload->>'guestId','')::uuid;
 IF g IS NOT NULL THEN
 SELECT coalesce((x->>'fee_cents')::bigint,0) INTO fee FROM jsonb_array_elements(NEW.payload->'bill'->'guests') x WHERE x->>'id'=g::text;
 ELSE
 SELECT coalesce(sum(round(total*100)),0) INTO subtotal FROM public.orders WHERE tenant_id=NEW.tenant_id AND NEW.payload->'orderIds' ? id::text AND status<>'cancelado';
 fee:=greatest(NEW.amount_cents-subtotal,0);
 END IF;
 fee:=least(greatest(coalesce(fee,0),0),NEW.amount_cents);
 WITH items AS (SELECT oi.id,oi.order_id,oi.guest_id,round(oi.unit_price*oi.quantity*100)::bigint cents FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id WHERE o.tenant_id=NEW.tenant_id AND NEW.payload->'orderIds' ? o.id::text AND o.status<>'cancelado'),
 parts AS (
 SELECT i.*,CASE WHEN g IS NULL THEN i.cents
 WHEN EXISTS(SELECT 1 FROM public.order_item_splits s WHERE s.order_item_id=i.id) THEN CASE WHEN EXISTS(SELECT 1 FROM public.order_item_splits s WHERE s.order_item_id=i.id AND s.guest_id=g) THEN i.cents/(SELECT count(*) FROM public.order_item_splits s WHERE s.order_item_id=i.id)+CASE WHEN (SELECT count(*) FROM public.order_item_splits s WHERE s.order_item_id=i.id AND s.guest_id<=g)<=i.cents%(SELECT count(*) FROM public.order_item_splits s WHERE s.order_item_id=i.id) THEN 1 ELSE 0 END ELSE 0 END
 WHEN i.guest_id=g THEN i.cents
 WHEN i.guest_id IS NULL THEN i.cents/greatest(jsonb_array_length(NEW.payload->'bill'->'guests'),1)+CASE WHEN (SELECT count(*) FROM jsonb_array_elements(NEW.payload->'bill'->'guests') x WHERE x->>'id'<=g::text)<=i.cents%greatest(jsonb_array_length(NEW.payload->'bill'->'guests'),1) THEN 1 ELSE 0 END
 ELSE 0 END weight FROM items i),
 weights AS (SELECT order_id,sum(weight) weight FROM parts GROUP BY order_id HAVING sum(weight)>0)
 SELECT coalesce(jsonb_agg(jsonb_build_object('order_id',order_id,'weight',weight)),'[]'::jsonb) INTO weights_json FROM weights;
 NEW.service_fee_breakdown:=public.allocate_service_fee(fee,weights_json);
 RETURN NEW;
END $$;