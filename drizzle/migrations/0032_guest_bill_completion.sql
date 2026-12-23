CREATE OR REPLACE FUNCTION public.settle_guest_bill(_charge_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE p public.mercadopago_payments; b jsonb; BEGIN
SELECT * INTO p FROM public.mercadopago_payments WHERE id=_charge_id AND status='paid' AND scope='order' AND payload ? 'guestId'; IF NOT FOUND THEN RETURN; END IF;
PERFORM 1 FROM public.tables WHERE id=(p.payload->>'tableId')::uuid FOR UPDATE;
b:=public.table_bill_snapshot((p.payload->>'tableId')::uuid);
IF EXISTS(SELECT 1 FROM jsonb_array_elements(b->'guests') g WHERE (g->>'paid_cents')::bigint < (g->>'total_cents')::bigint) THEN RETURN; END IF;
UPDATE public.orders o SET payment_method='online' WHERE o.tenant_id=p.tenant_id AND p.payload->'orderIds' ? o.id::text AND o.payment_method IS NULL;
END $$;
REVOKE ALL ON FUNCTION public.settle_guest_bill(uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.settle_guest_bill(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.guard_bill_in_payment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE t public.tables; BEGIN
SELECT * INTO t FROM public.tables WHERE tenant_id=NEW.tenant_id AND name=NEW.table_name LIMIT 1 FOR UPDATE;
IF FOUND AND t.status<>'free' AND EXISTS(SELECT 1 FROM public.mercadopago_payments p WHERE p.scope='order' AND p.kind='mesa' AND p.payload->>'tableId'=t.id::text AND p.payload->>'sessionId'=t.bill_session_id::text AND p.payload ? 'guestId' AND p.status IN ('pending','paid')) THEN RAISE EXCEPTION 'bill_payment_in_progress'; END IF;
RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.guard_bill_in_payment() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_bill_in_payment BEFORE INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.guard_bill_in_payment();