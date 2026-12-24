CREATE FUNCTION public.dispatch_waitlist(_tenant_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE desk public.tables; entry_id uuid; BEGIN
 FOR desk IN SELECT t.* FROM public.tables t WHERE t.tenant_id=_tenant_id AND t.status='free' AND NOT EXISTS(SELECT 1 FROM public.waitlist_entries w WHERE w.tenant_id=t.tenant_id AND w.notified_table_id=t.id AND w.status='called') ORDER BY t.capacity,t.name,t.id FOR UPDATE OF t SKIP LOCKED LOOP
 SELECT id INTO entry_id FROM public.waitlist_entries WHERE tenant_id=_tenant_id AND status='waiting' AND party_size<=desk.capacity ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF entry_id IS NOT NULL THEN UPDATE public.waitlist_entries SET status='called',notified_table_id=desk.id,notified_table_name=desk.name,notified_at=now(),updated_at=now() WHERE id=entry_id; END IF;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.dispatch_waitlist(uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.notify_waitlist_table_available() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NEW.status='free' AND OLD.status IS DISTINCT FROM 'free' THEN PERFORM public.dispatch_waitlist(NEW.tenant_id); END IF; RETURN NEW; END $$;
CREATE FUNCTION public.notify_waitlist_entry_available() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF TG_OP='INSERT' THEN IF NEW.status='waiting' THEN PERFORM public.dispatch_waitlist(NEW.tenant_id); END IF;
 ELSIF NEW.status='waiting' OR (OLD.status='called' AND NEW.status IN ('seated','cancelled')) THEN PERFORM public.dispatch_waitlist(NEW.tenant_id); END IF;
 RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.notify_waitlist_entry_available() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER notify_waitlist_on_entry AFTER INSERT OR UPDATE OF status ON public.waitlist_entries FOR EACH ROW EXECUTE FUNCTION public.notify_waitlist_entry_available();