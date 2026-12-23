CREATE TABLE public.order_cancellation_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES public.tenants(id),
 table_id uuid NOT NULL REFERENCES public.tables(id),
 order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id),
 guest_id uuid NOT NULL REFERENCES public.table_guests(id),
 reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 300),
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
 created_at timestamptz NOT NULL DEFAULT now(),
 resolved_at timestamptz,
 resolved_by uuid REFERENCES public.profiles(id)
);
GRANT SELECT ON public.order_cancellation_requests TO authenticated;
GRANT ALL ON public.order_cancellation_requests TO service_role;
ALTER TABLE public.order_cancellation_requests ENABLE ROW LEVEL SECURITY;
CREATE INDEX cancellation_tenant_status_created ON public.order_cancellation_requests(tenant_id,status,created_at);
CREATE INDEX cancellation_table ON public.order_cancellation_requests(table_id);
CREATE INDEX cancellation_guest ON public.order_cancellation_requests(guest_id);
CREATE INDEX cancellation_resolver ON public.order_cancellation_requests(resolved_by);
CREATE POLICY "Tenant isolation" ON public.order_cancellation_requests AS RESTRICTIVE FOR ALL TO authenticated USING (tenant_id IN (SELECT public.get_user_tenant_ids())) WITH CHECK (tenant_id IN (SELECT public.get_user_tenant_ids()));
CREATE POLICY "Service staff read cancellation requests" ON public.order_cancellation_requests FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.tenant_members m WHERE m.tenant_id=order_cancellation_requests.tenant_id AND m.user_id=auth.uid() AND m.role IN ('owner','manager','waiter')) OR public.has_role(auth.uid(),'owner'));

CREATE FUNCTION public.order_cancellation_allowed(_order_id uuid,_table_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.orders o JOIN public.tables t ON t.id=_table_id AND o.tenant_id=t.tenant_id AND o.table_name=t.name
 WHERE o.id=_order_id AND o.status IN ('novo','preparando','pronto') AND o.payment_method IS NULL AND t.status<>'free'
 AND o.created_at>coalesce(t.bill_started_at,now()-interval '24 hours')
 AND NOT EXISTS(SELECT 1 FROM public.mercadopago_payments p WHERE p.tenant_id=o.tenant_id AND p.scope='order' AND p.status IN ('pending','paid') AND
 (p.order_id=o.id OR p.payload->'orderIds' ? o.id::text OR (p.payload->>'tableId'=t.id::text AND (p.payload->>'sessionId'=t.bill_session_id::text OR NOT (p.payload ? 'sessionId'))))))
$$;
REVOKE ALL ON FUNCTION public.order_cancellation_allowed(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.order_cancellation_allowed(uuid,uuid) TO service_role;

CREATE FUNCTION public.guest_request_order_cancellation(_table_id uuid,_token uuid,_order_id uuid,_reason text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.tables; o public.orders; g jsonb; r public.order_cancellation_requests;
BEGIN
 SELECT * INTO t FROM public.tables WHERE id=_table_id FOR UPDATE;
 g:=public.guest_by_token(_token,_table_id);
 IF t.id IS NULL OR g IS NULL THEN RAISE EXCEPTION 'Acesso à mesa inválido.'; END IF;
 SELECT * INTO o FROM public.orders WHERE id=_order_id AND tenant_id=t.tenant_id AND table_name=t.name FOR UPDATE;
 IF o.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.order_items WHERE order_id=o.id) OR EXISTS(SELECT 1 FROM public.order_items oi LEFT JOIN public.table_guests ig ON ig.id=oi.guest_id WHERE oi.order_id=o.id AND coalesce(ig.canonical_guest_id,ig.id) IS DISTINCT FROM (g->>'id')::uuid) THEN RAISE EXCEPTION 'Só é possível solicitar o cancelamento dos seus próprios pedidos.'; END IF;
 SELECT * INTO r FROM public.order_cancellation_requests WHERE order_id=o.id;
 IF FOUND THEN RETURN to_jsonb(r); END IF;
 IF NOT public.order_cancellation_allowed(o.id,t.id) THEN RAISE EXCEPTION 'Não é possível cancelar pedido entregue, pago ou com pagamento em andamento.'; END IF;
 IF _reason IS NULL OR length(trim(_reason)) NOT BETWEEN 1 AND 300 THEN RAISE EXCEPTION 'Informe um motivo de até 300 caracteres.'; END IF;
 INSERT INTO public.order_cancellation_requests(tenant_id,table_id,order_id,guest_id,reason) VALUES(t.tenant_id,t.id,o.id,(g->>'id')::uuid,trim(_reason)) RETURNING * INTO r;
 RETURN to_jsonb(r);
END $$;
REVOKE ALL ON FUNCTION public.guest_request_order_cancellation(uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guest_request_order_cancellation(uuid,uuid,uuid,text) TO anon,authenticated,service_role;

CREATE FUNCTION public.get_guest_order_cancellations(_table_id uuid,_token uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE g jsonb;
BEGIN
 g:=public.guest_by_token(_token,_table_id);
 IF g IS NULL THEN RAISE EXCEPTION 'Acesso à mesa inválido.'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'order_id',r.order_id,'status',r.status,'reason',r.reason) ORDER BY r.created_at),'[]'::jsonb) FROM public.order_cancellation_requests r JOIN public.tables t ON t.id=r.table_id JOIN public.orders o ON o.id=r.order_id WHERE r.table_id=_table_id AND r.guest_id=(g->>'id')::uuid AND r.tenant_id=t.tenant_id AND o.created_at>coalesce(t.bill_started_at,now()-interval '24 hours'));
END $$;
REVOKE ALL ON FUNCTION public.get_guest_order_cancellations(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_guest_order_cancellations(uuid,uuid) TO anon,authenticated,service_role;

CREATE FUNCTION public.list_order_cancellations(_tenant_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT (EXISTS(SELECT 1 FROM public.tenant_members WHERE tenant_id=_tenant_id AND user_id=auth.uid() AND role IN ('owner','manager','waiter')) OR public.has_role(auth.uid(),'owner')) THEN RAISE EXCEPTION 'Apenas a equipe de atendimento deste estabelecimento pode conferir cancelamentos.'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'order_id',o.id,'order_number',o.order_number,'table_name',o.table_name,'guest_name',g.name,'reason',r.reason,'total',o.total,'can_approve',public.order_cancellation_allowed(o.id,t.id),'items',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',m.name,'quantity',oi.quantity)),'[]'::jsonb) FROM public.order_items oi JOIN public.menu_items m ON m.id=oi.menu_item_id WHERE oi.order_id=o.id)) ORDER BY r.created_at),'[]'::jsonb) FROM public.order_cancellation_requests r JOIN public.orders o ON o.id=r.order_id JOIN public.table_guests g ON g.id=r.guest_id JOIN public.tables t ON t.id=r.table_id WHERE r.tenant_id=_tenant_id AND r.status='pending');
END $$;
REVOKE ALL ON FUNCTION public.list_order_cancellations(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_order_cancellations(uuid) TO authenticated,service_role;

CREATE FUNCTION public.resolve_order_cancellation(_request_id uuid,_approve boolean) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.order_cancellation_requests; t public.tables; o public.orders;
BEGIN
 SELECT * INTO r FROM public.order_cancellation_requests WHERE id=_request_id;
 IF r.id IS NULL OR auth.uid() IS NULL OR NOT (EXISTS(SELECT 1 FROM public.tenant_members WHERE tenant_id=r.tenant_id AND user_id=auth.uid() AND role IN ('owner','manager','waiter')) OR public.has_role(auth.uid(),'owner')) THEN RAISE EXCEPTION 'Sem permissão para decidir este cancelamento.'; END IF;
 SELECT * INTO t FROM public.tables WHERE id=r.table_id FOR UPDATE;
 SELECT * INTO o FROM public.orders WHERE id=r.order_id FOR UPDATE;
 SELECT * INTO r FROM public.order_cancellation_requests WHERE id=_request_id FOR UPDATE;
 IF r.status<>'pending' THEN RETURN r.status; END IF;
 IF _approve IS NULL THEN RAISE EXCEPTION 'Informe a decisão.'; END IF;
 IF _approve AND NOT public.order_cancellation_allowed(o.id,t.id) THEN RAISE EXCEPTION 'Pedido entregue, pago ou com pagamento em andamento. O cancelamento não pode ser autorizado.'; END IF;
 IF _approve THEN UPDATE public.orders SET status='cancelado',updated_at=now() WHERE id=o.id AND tenant_id=r.tenant_id; END IF;
 UPDATE public.order_cancellation_requests SET status=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,resolved_at=now(),resolved_by=auth.uid() WHERE id=r.id RETURNING * INTO r;
 RETURN r.status;
END $$;
REVOKE ALL ON FUNCTION public.resolve_order_cancellation(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.resolve_order_cancellation(uuid,boolean) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.get_qr_orders(_qr_token uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
SELECT coalesce(jsonb_agg(to_jsonb(o)-'client_request_id'||jsonb_build_object('order_items',(SELECT coalesce(jsonb_agg(to_jsonb(oi)||jsonb_build_object('menu_items',jsonb_build_object('name',m.name))),'[]'::jsonb) FROM public.order_items oi JOIN public.menu_items m ON m.id=oi.menu_item_id WHERE oi.order_id=o.id)) ORDER BY o.created_at DESC),'[]'::jsonb) FROM public.tables t JOIN public.orders o ON o.tenant_id=t.tenant_id AND o.table_name=t.name WHERE t.qr_token=_qr_token AND o.status IN ('novo','preparando','pronto','entregue','cancelado') AND o.created_at>coalesce(t.bill_started_at,now()-interval '24 hours') $$;