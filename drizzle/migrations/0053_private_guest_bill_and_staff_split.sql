ALTER TABLE public.order_item_splits ADD COLUMN amount_cents integer CHECK (amount_cents IS NULL OR amount_cents >= 0);

CREATE OR REPLACE FUNCTION public.table_bill_item_parts(_table_id uuid)
RETURNS TABLE(item_id uuid, order_id uuid, recipient uuid, cents bigint, part bigint, fixed boolean, n integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
WITH t AS (SELECT * FROM public.tables WHERE id=_table_id),
guests AS (SELECT g.id FROM public.table_guests g WHERE g.table_id=_table_id AND g.canonical_guest_id IS NULL AND g.created_at>coalesce((SELECT bill_started_at FROM t),now()-interval '24 hours')),
items AS (SELECT oi.id,oi.order_id,(SELECT coalesce(x.canonical_guest_id,x.id) FROM public.table_guests x WHERE x.id=oi.guest_id) guest_id,round(oi.unit_price*oi.quantity*100)::bigint cents FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id JOIN t ON o.tenant_id=t.tenant_id AND o.table_name=t.name WHERE o.status<>'cancelado' AND o.created_at>coalesce(t.bill_started_at,now()-interval '24 hours') AND o.payment_method IS NULL),
recipients AS (
  SELECT i.id,i.order_id,i.cents,s.guest_id recipient,s.amount_cents::bigint amount FROM items i JOIN public.order_item_splits s ON s.order_item_id=i.id JOIN guests g ON g.id=s.guest_id
  UNION ALL
  SELECT i.id,i.order_id,i.cents,g.id,NULL::bigint FROM items i CROSS JOIN guests g WHERE NOT EXISTS(SELECT 1 FROM public.order_item_splits s WHERE s.order_item_id=i.id) AND (i.guest_id=g.id OR i.guest_id IS NULL)),
ranked AS (SELECT r.*, count(*) OVER(PARTITION BY r.id) n, count(*) FILTER (WHERE r.amount IS NULL) OVER(PARTITION BY r.id) n_free, greatest(r.cents-coalesce(sum(r.amount) OVER(PARTITION BY r.id),0),0)::bigint rest, row_number() OVER(PARTITION BY r.id,(r.amount IS NULL) ORDER BY r.recipient) rn FROM recipients r)
SELECT id,order_id,recipient,cents, CASE WHEN amount IS NOT NULL THEN amount ELSE rest/n_free + CASE WHEN rn<=rest%n_free THEN 1 ELSE 0 END END::bigint, amount IS NOT NULL, n::integer FROM ranked
$$;
REVOKE EXECUTE ON FUNCTION public.table_bill_item_parts(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.table_bill_shares(_table_id uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
WITH t AS (SELECT t.*, tn.service_fee_percent FROM public.tables t JOIN public.tenants tn ON tn.id=t.tenant_id WHERE t.id=_table_id),
guests AS (SELECT g.id,g.name FROM public.table_guests g WHERE g.table_id=_table_id AND g.canonical_guest_id IS NULL AND g.created_at>coalesce((SELECT bill_started_at FROM t),now()-interval '24 hours')),
items AS (SELECT round(oi.unit_price*oi.quantity*100)::bigint cents FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id JOIN t ON o.tenant_id=t.tenant_id AND o.table_name=t.name WHERE o.status<>'cancelado' AND o.created_at>coalesce(t.bill_started_at,now()-interval '24 hours') AND o.payment_method IS NULL),
parts AS MATERIALIZED (SELECT * FROM public.table_bill_item_parts(_table_id)),
subtotals AS (SELECT g.id,g.name,coalesce(sum(p.part),0)::bigint subtotal FROM guests g LEFT JOIN parts p ON p.recipient=g.id GROUP BY g.id,g.name),
fee AS (SELECT round(coalesce(sum(cents),0)*(SELECT service_fee_percent FROM t)/100)::bigint total FROM items),
fee_parts AS (SELECT s.*, CASE WHEN sum(subtotal) OVER()>0 THEN floor((SELECT total FROM fee)*subtotal::numeric/sum(subtotal) OVER())::bigint ELSE 0 END base_fee FROM subtotals s),
final AS (SELECT *, base_fee+CASE WHEN subtotal>0 AND row_number() OVER(ORDER BY (subtotal>0) DESC,id)<= (SELECT total FROM fee)-sum(base_fee) OVER() THEN 1 ELSE 0 END fee_cents FROM fee_parts),
charges AS (SELECT p.* FROM public.mercadopago_payments p WHERE p.scope='order' AND p.kind='mesa' AND p.payload->>'tableId'=_table_id::text AND p.payload->>'sessionId'=(SELECT bill_session_id::text FROM public.tables WHERE id=_table_id) AND p.payload ? 'guestId' AND p.status IN ('pending','paid'))
SELECT jsonb_build_object('table_id',_table_id,'total_cents',coalesce((SELECT sum(subtotal+fee_cents) FROM final),0),'guests',coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'subtotal_cents',f.subtotal,'fee_cents',f.fee_cents,'total_cents',f.subtotal+f.fee_cents,'paid_cents',coalesce((SELECT sum(c.amount_cents) FROM charges c WHERE c.payload->>'guestId'=f.id::text AND c.status='paid'),0),'pending',EXISTS(SELECT 1 FROM charges c WHERE c.payload->>'guestId'=f.id::text AND c.status='pending')) ORDER BY f.id) FROM final f),'[]'::jsonb));
$function$;

CREATE OR REPLACE FUNCTION public.table_bill_locked(_table_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
SELECT EXISTS(SELECT 1 FROM public.tables t JOIN public.mercadopago_payments p ON p.tenant_id=t.tenant_id WHERE t.id=_table_id AND p.scope='order' AND p.kind='mesa' AND p.status IN ('paid','pending') AND (p.payload->>'tableId'=t.id::text AND p.payload->>'sessionId'=t.bill_session_id::text OR (NOT(p.payload ? 'guestId') AND EXISTS(SELECT 1 FROM public.orders o WHERE o.tenant_id=t.tenant_id AND o.table_name=t.name AND o.created_at>coalesce(t.bill_started_at,now()-interval '24 hours') AND p.payload->'orderIds' ? o.id::text))))
$$;
REVOKE EXECUTE ON FUNCTION public.table_bill_locked(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_table_bill(_table_id uuid, _token uuid DEFAULT NULL::uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE t public.tables; me uuid; b jsonb; its jsonb; mine jsonb;
BEGIN
SELECT * INTO t FROM public.tables WHERE id=_table_id;
IF t.id IS NULL THEN RAISE EXCEPTION 'not_allowed'; END IF;
IF _token IS NOT NULL THEN
  SELECT coalesce(g.canonical_guest_id,g.id) INTO me FROM public.table_guests g WHERE g.table_id=t.id AND g.session_token=_token AND g.created_at>coalesce(t.bill_started_at,now()-interval '24 hours') LIMIT 1;
  IF me IS NULL THEN RAISE EXCEPTION 'not_allowed'; END IF;
  b:=public.table_bill_snapshot(t.id);
  SELECT coalesce(jsonb_agg(value),'[]'::jsonb) INTO mine FROM jsonb_array_elements(b->'guests') WHERE value->>'id'=me::text;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.item_id,'name',m.name,'quantity',oi.quantity,'order_number',o.order_number,'total_cents',p.cents,'my_cents',p.part,'shared',p.n>1) ORDER BY o.created_at,m.name,oi.id),'[]'::jsonb) INTO its
    FROM public.table_bill_item_parts(t.id) p JOIN public.order_items oi ON oi.id=p.item_id JOIN public.orders o ON o.id=oi.order_id JOIN public.menu_items m ON m.id=oi.menu_item_id WHERE p.recipient=me;
  RETURN jsonb_build_object('table_id',t.id,'total_cents',coalesce((mine->0->>'total_cents')::bigint,0),'guests',mine,'items',its,'locked',public.table_bill_locked(t.id));
END IF;
IF t.tenant_id NOT IN (SELECT public.get_user_tenant_ids()) THEN RAISE EXCEPTION 'not_allowed'; END IF;
b:=public.table_bill_snapshot(t.id);
WITH p AS MATERIALIZED (SELECT * FROM public.table_bill_item_parts(t.id))
SELECT coalesce(jsonb_agg(jsonb_build_object('id',oi.id,'name',m.name,'quantity',oi.quantity,'order_number',o.order_number,'total_cents',round(oi.unit_price*oi.quantity*100)::bigint,'shares',coalesce((SELECT jsonb_agg(jsonb_build_object('guest_id',p.recipient,'cents',p.part,'fixed',p.fixed) ORDER BY p.recipient) FROM p WHERE p.item_id=oi.id),'[]'::jsonb)) ORDER BY o.created_at,m.name,oi.id),'[]'::jsonb) INTO its
  FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id JOIN public.menu_items m ON m.id=oi.menu_item_id
  WHERE o.tenant_id=t.tenant_id AND o.table_name=t.name AND o.status<>'cancelado' AND o.payment_method IS NULL AND o.created_at>coalesce(t.bill_started_at,now()-interval '24 hours');
RETURN b || jsonb_build_object('items',its,'locked',public.table_bill_locked(t.id));
END $function$;

CREATE OR REPLACE FUNCTION public.staff_set_item_shares(_table_id uuid, _item_id uuid, _shares jsonb, _mode text DEFAULT 'item')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE t public.tables; i record; cents bigint; fixed_sum bigint; n_free integer; negative boolean;
BEGIN
SELECT * INTO t FROM public.tables WHERE id=_table_id FOR UPDATE;
IF NOT FOUND OR auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'owner') OR EXISTS(SELECT 1 FROM public.tenant_members tm WHERE tm.tenant_id=t.tenant_id AND tm.user_id=auth.uid() AND tm.role IN ('owner','manager','waiter','cashier'))) THEN RAISE EXCEPTION 'not_allowed'; END IF;
IF _mode NOT IN ('item','equal','own') THEN RAISE EXCEPTION 'invalid_shares'; END IF;
IF public.table_bill_locked(t.id) THEN RAISE EXCEPTION 'bill_locked'; END IF;
IF _mode='item' THEN
  IF _shares IS NULL OR jsonb_typeof(_shares)<>'array' OR jsonb_array_length(_shares) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'invalid_shares'; END IF;
  IF (SELECT count(DISTINCT s->>'guest_id') FROM jsonb_array_elements(_shares) s)<>jsonb_array_length(_shares) THEN RAISE EXCEPTION 'invalid_shares'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(_shares) s WHERE NOT EXISTS(SELECT 1 FROM public.table_guests g WHERE g.id=(s->>'guest_id')::uuid AND g.canonical_guest_id IS NULL AND g.table_id=t.id AND g.created_at>coalesce(t.bill_started_at,now()-interval '24 hours'))) THEN RAISE EXCEPTION 'invalid_guest'; END IF;
  SELECT round(oi.unit_price*oi.quantity*100)::bigint INTO cents FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id WHERE oi.id=_item_id AND o.tenant_id=t.tenant_id AND o.table_name=t.name AND o.status<>'cancelado' AND o.payment_method IS NULL AND o.created_at>coalesce(t.bill_started_at,now()-interval '24 hours');
  IF cents IS NULL THEN RAISE EXCEPTION 'invalid_item'; END IF;
  SELECT coalesce(sum((s->>'amount_cents')::bigint),0), count(*) FILTER (WHERE s->>'amount_cents' IS NULL), coalesce(bool_or((s->>'amount_cents')::bigint<0),false) INTO fixed_sum,n_free,negative FROM jsonb_array_elements(_shares) s;
  IF negative OR fixed_sum>cents OR (n_free=0 AND fixed_sum<>cents) THEN RAISE EXCEPTION 'invalid_amounts'; END IF;
  DELETE FROM public.order_item_splits WHERE order_item_id=_item_id;
  INSERT INTO public.order_item_splits(order_item_id,guest_id,tenant_id,amount_cents) SELECT _item_id,(s->>'guest_id')::uuid,t.tenant_id,(s->>'amount_cents')::integer FROM jsonb_array_elements(_shares) s;
  RETURN true;
END IF;
FOR i IN SELECT oi.id FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id WHERE o.tenant_id=t.tenant_id AND o.table_name=t.name AND o.created_at>coalesce(t.bill_started_at,now()-interval '24 hours') AND o.status<>'cancelado' AND o.payment_method IS NULL LOOP
  DELETE FROM public.order_item_splits WHERE order_item_id=i.id;
  IF _mode='equal' THEN INSERT INTO public.order_item_splits(order_item_id,guest_id,tenant_id) SELECT i.id,g.id,t.tenant_id FROM public.table_guests g WHERE g.table_id=t.id AND g.canonical_guest_id IS NULL AND g.created_at>coalesce(t.bill_started_at,now()-interval '24 hours'); END IF;
END LOOP;
RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.staff_set_item_shares(uuid,uuid,jsonb,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_set_item_shares(uuid,uuid,jsonb,text) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.guest_set_item_shares(uuid,uuid,uuid,uuid[],text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guest_toggle_split(uuid,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_qr_splits(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_qr_guests(uuid) FROM PUBLIC, anon, authenticated;
COMMENT ON FUNCTION public.guest_set_item_shares(uuid,uuid,uuid,uuid[],text) IS 'DEPRECATED: only staff split the bill, via staff_set_item_shares';
COMMENT ON FUNCTION public.guest_toggle_split(uuid,uuid,uuid,uuid) IS 'DEPRECATED: only staff split the bill, via staff_set_item_shares';
COMMENT ON FUNCTION public.get_qr_splits(uuid) IS 'DEPRECATED: guests read only their own part through get_table_bill';
COMMENT ON FUNCTION public.get_qr_guests(uuid) IS 'DEPRECATED: guests no longer see the other occupants';

DROP FUNCTION public.get_qr_orders(uuid);
CREATE FUNCTION public.get_qr_orders(_qr_token uuid, _guest_token uuid DEFAULT NULL)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
WITH t AS (SELECT * FROM public.tables WHERE qr_token=_qr_token),
me AS (SELECT coalesce(g.canonical_guest_id,g.id) id FROM public.table_guests g JOIN t ON g.table_id=t.id WHERE _guest_token IS NOT NULL AND g.session_token=_guest_token AND g.created_at>coalesce(t.bill_started_at,now()-interval '24 hours') LIMIT 1),
ords AS (SELECT o.* FROM t JOIN public.orders o ON o.tenant_id=t.tenant_id AND o.table_name=t.name WHERE o.status IN ('novo','preparando','pronto','entregue','cancelado') AND o.created_at>coalesce(t.bill_started_at,now()-interval '24 hours')),
vis AS (SELECT oi.order_id, oi.unit_price*oi.quantity amount, to_jsonb(oi)||jsonb_build_object('menu_items',jsonb_build_object('name',m.name)) j FROM ords o JOIN public.order_items oi ON oi.order_id=o.id JOIN public.menu_items m ON m.id=oi.menu_item_id
  WHERE oi.guest_id=(SELECT id FROM me)
     OR EXISTS(SELECT 1 FROM public.order_item_splits s WHERE s.order_item_id=oi.id AND s.guest_id=(SELECT id FROM me))
     OR (oi.guest_id IS NULL AND NOT EXISTS(SELECT 1 FROM public.order_item_splits s WHERE s.order_item_id=oi.id)))
SELECT coalesce(jsonb_agg(to_jsonb(o)-'client_request_id'||jsonb_build_object('total',(SELECT sum(v.amount) FROM vis v WHERE v.order_id=o.id),'order_items',(SELECT jsonb_agg(v.j) FROM vis v WHERE v.order_id=o.id)) ORDER BY o.created_at DESC),'[]'::jsonb)
FROM ords o WHERE EXISTS(SELECT 1 FROM vis v WHERE v.order_id=o.id)
$function$;
GRANT EXECUTE ON FUNCTION public.get_qr_orders(uuid,uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guest_join(_table_id uuid, _name text, _phone text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE t public.tables; g public.table_guests; canon uuid; digits text:=regexp_replace(coalesce(_phone,''),'\D','','g');
BEGIN
SELECT * INTO t FROM public.tables WHERE id=_table_id FOR UPDATE;
IF t.id IS NULL OR length(btrim(_name)) NOT BETWEEN 1 AND 100 OR length(btrim(_phone)) NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION 'invalid_guest'; END IF;
IF t.status='free' THEN UPDATE public.tables SET status='occupied' WHERE id=t.id; END IF;
SELECT coalesce(x.canonical_guest_id,x.id) INTO canon FROM public.table_guests x WHERE x.table_id=t.id AND x.created_at>coalesce(t.bill_started_at,now()-interval '24 hours') AND digits<>'' AND regexp_replace(x.phone,'\D','','g')=digits AND lower(btrim(x.name))=lower(btrim(_name)) ORDER BY x.created_at LIMIT 1;
INSERT INTO public.table_guests(table_id,name,phone,tenant_id,canonical_guest_id) VALUES(t.id,btrim(_name),btrim(_phone),t.tenant_id,canon) RETURNING * INTO g;
RETURN jsonb_build_object('id',coalesce(canon,g.id),'name',g.name,'phone',g.phone,'session_token',g.session_token); END $function$;