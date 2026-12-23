ALTER TABLE public.waitlist_entries ADD COLUMN notified_table_id uuid REFERENCES public.tables(id), ADD COLUMN notified_table_name text, ADD COLUMN notified_at timestamptz;
CREATE INDEX waitlist_notified_table_idx ON public.waitlist_entries(notified_table_id) WHERE status='called';
CREATE FUNCTION public.notify_waitlist_table_available() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE entry_id uuid; BEGIN
 IF NEW.status <> 'free' OR OLD.status = 'free' THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.waitlist_entries WHERE tenant_id=NEW.tenant_id AND notified_table_id=NEW.id AND status='called') THEN RETURN NEW; END IF;
 SELECT id INTO entry_id FROM public.waitlist_entries WHERE tenant_id=NEW.tenant_id AND status='waiting' AND party_size<=NEW.capacity ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF entry_id IS NOT NULL THEN UPDATE public.waitlist_entries SET status='called',notified_table_id=NEW.id,notified_table_name=NEW.name,notified_at=now(),updated_at=now() WHERE id=entry_id; END IF;
 RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.notify_waitlist_table_available() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER notify_waitlist_on_free_table AFTER UPDATE OF status ON public.tables FOR EACH ROW EXECUTE FUNCTION public.notify_waitlist_table_available();
CREATE OR REPLACE FUNCTION public.get_waitlist_entry(_slug text,_request_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT jsonb_build_object('name',w.name,'party_size',w.party_size,'status',w.status,'updated_at',w.updated_at,'table_name',w.notified_table_name,'notified_at',w.notified_at) FROM public.waitlist_entries w JOIN public.tenants t ON t.id=w.tenant_id WHERE t.slug=lower(btrim(_slug)) AND t.is_active AND w.client_request_id=_request_id; $$;