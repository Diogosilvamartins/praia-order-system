CREATE OR REPLACE FUNCTION public.table_bill_snapshot(_table_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ DECLARE b jsonb; gs jsonb; BEGIN
SELECT payload->'bill' INTO b FROM public.mercadopago_payments WHERE scope='order' AND kind='mesa' AND payload->>'tableId'=_table_id::text AND payload ? 'guestId' AND status IN ('pending','paid') ORDER BY created_at LIMIT 1;
IF b IS NULL THEN RETURN public.table_bill_shares(_table_id); END IF;
SELECT jsonb_agg(value || jsonb_build_object('paid_cents',coalesce((SELECT sum(p.amount_cents) FROM public.mercadopago_payments p WHERE p.scope='order' AND p.payload->>'tableId'=_table_id::text AND p.payload->>'guestId'=value->>'id' AND p.status='paid'),0),'pending',EXISTS(SELECT 1 FROM public.mercadopago_payments p WHERE p.scope='order' AND p.payload->>'tableId'=_table_id::text AND p.payload->>'guestId'=value->>'id' AND p.status='pending'))) INTO gs FROM jsonb_array_elements(b->'guests');
RETURN b || jsonb_build_object('guests',gs); END $$;
REVOKE ALL ON FUNCTION public.table_bill_snapshot(uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.table_bill_snapshot(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.get_table_bill(_table_id uuid,_token uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM public.table_guests WHERE table_id=_table_id AND session_token=_token AND created_at>now()-interval '24 hours') AND NOT EXISTS(SELECT 1 FROM public.tables WHERE id=_table_id AND tenant_id IN(SELECT public.get_user_tenant_ids())) THEN RAISE EXCEPTION 'not_allowed'; END IF;
RETURN public.table_bill_snapshot(_table_id); END $$;
CREATE OR REPLACE FUNCTION public.guard_partial_table_close() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE b jsonb; BEGIN
IF NEW.status='free' AND OLD.status<>'free' AND EXISTS(SELECT 1 FROM public.mercadopago_payments WHERE payload->>'tableId'=NEW.id::text AND payload ? 'guestId' AND status IN ('pending','paid')) THEN
b:=public.table_bill_snapshot(NEW.id);
IF EXISTS(SELECT 1 FROM jsonb_array_elements(b->'guests') g WHERE (g->>'paid_cents')::bigint < (g->>'total_cents')::bigint) THEN RAISE EXCEPTION 'guest_balance_remaining'; END IF;
END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.guard_partial_table_close() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_partial_table_close BEFORE UPDATE ON public.tables FOR EACH ROW EXECUTE FUNCTION public.guard_partial_table_close();