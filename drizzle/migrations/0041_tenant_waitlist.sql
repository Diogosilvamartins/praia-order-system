CREATE TABLE public.waitlist_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES public.tenants(id), name text NOT NULL, phone text NOT NULL, party_size integer NOT NULL, status text NOT NULL DEFAULT 'waiting', client_request_id uuid NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT waitlist_name_valid CHECK (char_length(btrim(name)) BETWEEN 2 AND 100), CONSTRAINT waitlist_phone_valid CHECK (phone ~ '^[0-9]{10,15}$'), CONSTRAINT waitlist_party_valid CHECK (party_size BETWEEN 1 AND 100), CONSTRAINT waitlist_status_valid CHECK (status IN ('waiting','called','seated','cancelled'))
);
GRANT SELECT ON public.waitlist_entries TO authenticated;
GRANT ALL ON public.waitlist_entries TO service_role;
ALTER TABLE public.waitlist_entries ENABLE ROW LEVEL SECURITY;
CREATE INDEX waitlist_tenant_status_created_idx ON public.waitlist_entries(tenant_id,status,created_at,id);
CREATE FUNCTION public.waitlist_staff_tenant_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT tenant_id FROM public.tenant_members WHERE user_id=(select auth.uid()) AND role IN ('owner','manager','waiter','cashier') UNION SELECT id FROM public.tenants WHERE (select public.has_role((select auth.uid()),'owner')); $$;
REVOKE ALL ON FUNCTION public.waitlist_staff_tenant_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waitlist_staff_tenant_ids() TO authenticated,service_role;
CREATE POLICY "Staff read waitlist" ON public.waitlist_entries FOR SELECT TO authenticated USING (tenant_id IN (select public.waitlist_staff_tenant_ids()));
CREATE POLICY "Tenant isolation" ON public.waitlist_entries AS RESTRICTIVE FOR ALL TO authenticated USING (tenant_id IN (select public.get_user_tenant_ids())) WITH CHECK (tenant_id IN (select public.get_user_tenant_ids()));
CREATE FUNCTION public.join_waitlist(_slug text,_name text,_phone text,_party_size integer,_request_id uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE tid uuid; eid uuid; BEGIN
 SELECT id INTO tid FROM public.tenants WHERE slug=lower(btrim(_slug)) AND is_active;
 IF tid IS NULL THEN RAISE EXCEPTION 'Estabelecimento não encontrado'; END IF;
 IF _request_id IS NULL THEN RAISE EXCEPTION 'Identificador obrigatório'; END IF;
 INSERT INTO public.waitlist_entries(tenant_id,name,phone,party_size,client_request_id) VALUES(tid,btrim(_name),regexp_replace(_phone,'[^0-9]','','g'),_party_size,_request_id) ON CONFLICT(client_request_id) DO NOTHING RETURNING id INTO eid;
 IF eid IS NULL THEN SELECT id INTO eid FROM public.waitlist_entries WHERE client_request_id=_request_id AND tenant_id=tid AND name=btrim(_name) AND phone=regexp_replace(_phone,'[^0-9]','','g') AND party_size=_party_size; END IF;
 IF eid IS NULL THEN RAISE EXCEPTION 'Cadastro não corresponde à solicitação'; END IF;
 RETURN eid; END $$;
REVOKE ALL ON FUNCTION public.join_waitlist(text,text,text,integer,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_waitlist(text,text,text,integer,uuid) TO anon,authenticated,service_role;
CREATE FUNCTION public.staff_join_waitlist(_tenant_id uuid,_name text,_phone text,_party_size integer,_request_id uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE slug_value text; BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.waitlist_staff_tenant_ids() s WHERE s=_tenant_id) THEN RAISE EXCEPTION 'Acesso negado'; END IF;
 SELECT slug INTO slug_value FROM public.tenants WHERE id=_tenant_id;
 RETURN public.join_waitlist(slug_value,_name,_phone,_party_size,_request_id); END $$;
REVOKE ALL ON FUNCTION public.staff_join_waitlist(uuid,text,text,integer,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_join_waitlist(uuid,text,text,integer,uuid) TO authenticated,service_role;
CREATE FUNCTION public.set_waitlist_status(_tenant_id uuid,_entry_id uuid,_status text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.waitlist_staff_tenant_ids() s WHERE s=_tenant_id) THEN RAISE EXCEPTION 'Acesso negado'; END IF;
 IF _status NOT IN ('waiting','called','seated','cancelled') OR _status IS NULL THEN RAISE EXCEPTION 'Situação inválida'; END IF;
 UPDATE public.waitlist_entries SET status=_status,updated_at=now() WHERE id=_entry_id AND tenant_id=_tenant_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Cadastro não encontrado'; END IF;
 RETURN true; END $$;
REVOKE ALL ON FUNCTION public.set_waitlist_status(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_waitlist_status(uuid,uuid,text) TO authenticated,service_role;