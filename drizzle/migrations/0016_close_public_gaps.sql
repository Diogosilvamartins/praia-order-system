-- 1. table_guests: no direct public read
DROP POLICY "Public reads recent guests" ON public.table_guests;

CREATE FUNCTION public.get_qr_guests(_qr_token uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name) ORDER BY g.created_at), '[]'::jsonb)
  FROM public.tables t
  JOIN public.table_guests g ON g.table_id = t.id
  WHERE t.qr_token = _qr_token AND g.created_at > now() - interval '24 hours'
$$;

-- 2. waiter_calls: staff only; customers go through their table's QR code
DROP POLICY "Create pending calls" ON public.waiter_calls;
DROP POLICY "Read recent calls or staff" ON public.waiter_calls;
DROP POLICY "Cancel pending call or staff" ON public.waiter_calls;
CREATE POLICY "Staff creates waiter_calls" ON public.waiter_calls FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff reads waiter_calls" ON public.waiter_calls FOR SELECT TO authenticated
  USING ((SELECT public.is_staff()));
CREATE POLICY "Staff updates waiter_calls" ON public.waiter_calls FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff())) WITH CHECK ((SELECT public.is_staff()));

CREATE FUNCTION public.get_qr_waiter_call(_qr_token uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id FROM public.tables t
  JOIN public.waiter_calls c ON c.table_id = t.id
  WHERE t.qr_token = _qr_token AND c.status = 'pending'
  ORDER BY c.created_at DESC LIMIT 1
$$;

CREATE FUNCTION public.qr_call_waiter(_qr_token uuid, _guest_token uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _t record;
  _g record;
  _id uuid;
BEGIN
  SELECT t.id, t.name, t.tenant_id, t.assigned_waiter_id INTO _t
  FROM public.tables t JOIN public.tenants tn ON tn.id = t.tenant_id
  WHERE t.qr_token = _qr_token AND tn.is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'table_not_found'; END IF;
  SELECT g.id, g.name INTO _g FROM public.table_guests g
  WHERE g.session_token = _guest_token AND g.table_id = _t.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'guest_not_found'; END IF;

  -- One open call per table
  SELECT c.id INTO _id FROM public.waiter_calls c
  WHERE c.table_id = _t.id AND c.status = 'pending' ORDER BY c.created_at DESC LIMIT 1;
  IF FOUND THEN RETURN _id; END IF;

  INSERT INTO public.waiter_calls (table_id, table_name, guest_id, guest_name, assigned_waiter_id, tenant_id, status)
  VALUES (_t.id, _t.name, _g.id, _g.name, _t.assigned_waiter_id, _t.tenant_id, 'pending')
  RETURNING id INTO _id;
  RETURN _id;
END $$;

CREATE FUNCTION public.qr_cancel_waiter_call(_qr_token uuid, _guest_token uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _table uuid;
BEGIN
  SELECT t.id INTO _table FROM public.tables t WHERE t.qr_token = _qr_token;
  IF NOT FOUND THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.table_guests g WHERE g.session_token = _guest_token AND g.table_id = _table) THEN
    RETURN false;
  END IF;
  UPDATE public.waiter_calls SET status = 'cancelled', resolved_at = now()
  WHERE table_id = _table AND status = 'pending';
  RETURN true;
END $$;

-- 3. app_settings: public values only for the establishment being visited
DROP POLICY "Read public settings" ON public.app_settings;
CREATE POLICY "Staff reads settings" ON public.app_settings FOR SELECT TO authenticated
  USING (key <> 'stripe_webhook_secret' AND (SELECT public.is_staff()));

CREATE FUNCTION public.get_public_settings(_tenant_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', s.key, 'value', s.value)), '[]'::jsonb)
  FROM public.app_settings s
  JOIN public.tenants t ON t.id = s.tenant_id AND t.is_active
  WHERE s.tenant_id = _tenant_id AND s.key IN ('whatsapp_number', 'delivery_fee', 'store_name')
$$;

REVOKE EXECUTE ON FUNCTION public.get_qr_guests(uuid), public.get_qr_waiter_call(uuid),
  public.qr_call_waiter(uuid, uuid), public.qr_cancel_waiter_call(uuid, uuid), public.get_public_settings(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_qr_guests(uuid), public.get_qr_waiter_call(uuid),
  public.qr_call_waiter(uuid, uuid), public.qr_cancel_waiter_call(uuid, uuid), public.get_public_settings(uuid)
  TO anon, authenticated, service_role;

-- 4. Menu images: writes only inside the folder named after the caller's own establishment
DROP POLICY "Admin insert menu-images" ON storage.objects;
DROP POLICY "Admin update menu-images" ON storage.objects;
DROP POLICY "Admin delete menu-images" ON storage.objects;
CREATE POLICY "Tenant admins insert menu-images" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'menu-images' AND (storage.foldername(name))[1] IN (SELECT public.admin_tenant_ids()::text));
CREATE POLICY "Tenant admins update menu-images" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'menu-images' AND (storage.foldername(name))[1] IN (SELECT public.admin_tenant_ids()::text))
  WITH CHECK (bucket_id = 'menu-images' AND (storage.foldername(name))[1] IN (SELECT public.admin_tenant_ids()::text));
CREATE POLICY "Tenant admins delete menu-images" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'menu-images' AND (storage.foldername(name))[1] IN (SELECT public.admin_tenant_ids()::text));