-- helper: caller has any staff role
CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid())
$$;
REVOKE EXECUTE ON FUNCTION public.is_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_staff() TO anon, authenticated, service_role;

-- ===== menu_items: public read stays, writes admin only
DROP POLICY "Allow public delete menu_items" ON public.menu_items;
DROP POLICY "Allow public insert menu_items" ON public.menu_items;
DROP POLICY "Allow public update menu_items" ON public.menu_items;
CREATE POLICY "Admin can insert menu_items" ON public.menu_items FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admin can update menu_items" ON public.menu_items FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admin can delete menu_items" ON public.menu_items FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));

-- ===== ingredients / recipe_items: staff read, admin write
DROP POLICY "Allow public read ingredients" ON public.ingredients;
DROP POLICY "Authenticated can delete ingredients" ON public.ingredients;
DROP POLICY "Authenticated can insert ingredients" ON public.ingredients;
DROP POLICY "Authenticated can update ingredients" ON public.ingredients;
CREATE POLICY "Staff can read ingredients" ON public.ingredients FOR SELECT TO authenticated
  USING ((select public.is_staff()));
CREATE POLICY "Admin can insert ingredients" ON public.ingredients FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admin can update ingredients" ON public.ingredients FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admin can delete ingredients" ON public.ingredients FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));

DROP POLICY "Allow public read recipe_items" ON public.recipe_items;
DROP POLICY "Authenticated can delete recipe_items" ON public.recipe_items;
DROP POLICY "Authenticated can insert recipe_items" ON public.recipe_items;
DROP POLICY "Authenticated can update recipe_items" ON public.recipe_items;
CREATE POLICY "Staff can read recipe_items" ON public.recipe_items FOR SELECT TO authenticated
  USING ((select public.is_staff()));
CREATE POLICY "Admin can insert recipe_items" ON public.recipe_items FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admin can update recipe_items" ON public.recipe_items FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admin can delete recipe_items" ON public.recipe_items FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));

-- ===== app_settings
DROP POLICY "Allow public insert app_settings" ON public.app_settings;
DROP POLICY "Allow public read app_settings" ON public.app_settings;
DROP POLICY "Allow public update app_settings" ON public.app_settings;
CREATE POLICY "Read public settings" ON public.app_settings FOR SELECT TO anon, authenticated
  USING (
    key IN ('whatsapp_number','delivery_fee','store_name','store_cnpj','waiter_call_mode')
    OR (key <> 'stripe_webhook_secret' AND (select public.is_staff()))
  );
CREATE POLICY "Admin can insert app_settings" ON public.app_settings FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admin can update app_settings" ON public.app_settings FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));

CREATE OR REPLACE FUNCTION public.get_payment_session(_session_id text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT value FROM public.app_settings
  WHERE length(_session_id) > 20 AND key = 'stripe_session_' || _session_id
  LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.get_payment_session(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_payment_session(text) TO anon, authenticated, service_role;

-- ===== orders
DROP POLICY "Allow public delete orders" ON public.orders;
DROP POLICY "Allow public insert orders" ON public.orders;
DROP POLICY "Allow public read orders" ON public.orders;
DROP POLICY "Allow public update orders" ON public.orders;
CREATE POLICY "Read recent orders or staff" ON public.orders FOR SELECT TO anon, authenticated
  USING (created_at > now() - interval '24 hours' OR (select public.is_staff()));
CREATE POLICY "Create new orders" ON public.orders FOR INSERT TO anon, authenticated
  WITH CHECK ((status = 'novo' AND total >= 0) OR (select public.is_staff()));
CREATE POLICY "Staff can update orders" ON public.orders FOR UPDATE TO authenticated
  USING ((select public.is_staff())) WITH CHECK ((select public.is_staff()));
CREATE POLICY "Admin can delete orders" ON public.orders FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));

-- ===== order_items
DROP POLICY "Allow public delete order_items" ON public.order_items;
DROP POLICY "Allow public insert order_items" ON public.order_items;
DROP POLICY "Allow public read order_items" ON public.order_items;
DROP POLICY "Allow public update order_items" ON public.order_items;
CREATE POLICY "Read items of visible orders" ON public.order_items FOR SELECT TO anon, authenticated
  USING (order_id IN (SELECT o.id FROM public.orders o));
CREATE POLICY "Add items to new orders" ON public.order_items FOR INSERT TO anon, authenticated
  WITH CHECK (
    (quantity > 0 AND unit_price >= 0
      AND order_id IN (SELECT o.id FROM public.orders o WHERE o.status = 'novo'))
    OR (select public.is_staff())
  );
CREATE POLICY "Admin can update order_items" ON public.order_items FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admin can delete order_items" ON public.order_items FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));

-- ===== table_guests: hide phone and session token from the public
DROP POLICY "Allow public insert table_guests" ON public.table_guests;
DROP POLICY "Allow public read table_guests" ON public.table_guests;
DROP POLICY "Allow public update table_guests" ON public.table_guests;
REVOKE ALL ON public.table_guests FROM anon;
GRANT SELECT (id, table_id, name, created_at) ON public.table_guests TO anon;
CREATE POLICY "Public reads recent guests" ON public.table_guests FOR SELECT TO anon
  USING (created_at > now() - interval '24 hours');
CREATE POLICY "Staff can read table_guests" ON public.table_guests FOR SELECT TO authenticated
  USING ((select public.is_staff()));

CREATE OR REPLACE FUNCTION public.guest_join(_table_id uuid, _name text, _phone text)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  WITH g AS (
    INSERT INTO public.table_guests (table_id, name, phone)
    SELECT t.id, btrim(_name), btrim(_phone)
    FROM public.tables t
    WHERE t.id = _table_id
      AND length(btrim(_name)) BETWEEN 1 AND 100
      AND length(btrim(_phone)) BETWEEN 1 AND 30
    RETURNING id, session_token, name, phone
  )
  SELECT to_jsonb(g) FROM g
$$;
CREATE OR REPLACE FUNCTION public.guest_by_token(_token uuid, _table_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', g.id, 'session_token', g.session_token, 'name', g.name, 'phone', g.phone)
  FROM public.table_guests g
  WHERE g.session_token = _token AND g.table_id = _table_id
  LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.guest_join(uuid, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.guest_by_token(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guest_join(uuid, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_by_token(uuid, uuid) TO anon, authenticated, service_role;

-- ===== order_item_splits
DROP POLICY "Allow public delete order_item_splits" ON public.order_item_splits;
DROP POLICY "Allow public insert order_item_splits" ON public.order_item_splits;
DROP POLICY "Allow public read order_item_splits" ON public.order_item_splits;
CREATE POLICY "Read splits of visible items" ON public.order_item_splits FOR SELECT TO anon, authenticated
  USING (order_item_id IN (SELECT oi.id FROM public.order_items oi));
CREATE POLICY "Split visible items" ON public.order_item_splits FOR INSERT TO anon, authenticated
  WITH CHECK (
    order_item_id IN (SELECT oi.id FROM public.order_items oi)
    AND guest_id IN (SELECT g.id FROM public.table_guests g)
  );
CREATE POLICY "Remove splits of visible items" ON public.order_item_splits FOR DELETE TO anon, authenticated
  USING (order_item_id IN (SELECT oi.id FROM public.order_items oi));

-- ===== waiter_calls
DROP POLICY "Allow public delete waiter_calls" ON public.waiter_calls;
DROP POLICY "Allow public insert waiter_calls" ON public.waiter_calls;
DROP POLICY "Allow public read waiter_calls" ON public.waiter_calls;
DROP POLICY "Allow public update waiter_calls" ON public.waiter_calls;
CREATE POLICY "Read recent calls or staff" ON public.waiter_calls FOR SELECT TO anon, authenticated
  USING (created_at > now() - interval '24 hours' OR (select public.is_staff()));
CREATE POLICY "Create pending calls" ON public.waiter_calls FOR INSERT TO anon, authenticated
  WITH CHECK ((status = 'pending' AND resolved_at IS NULL) OR (select public.is_staff()));
CREATE POLICY "Cancel pending call or staff" ON public.waiter_calls FOR UPDATE TO anon, authenticated
  USING (status = 'pending' OR (select public.is_staff()))
  WITH CHECK (status = 'cancelled' OR (select public.is_staff()));
CREATE POLICY "Admin can delete waiter_calls" ON public.waiter_calls FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));

-- ===== storage: menu-images writes admin only
DROP POLICY "Public insert menu-images" ON storage.objects;
DROP POLICY "Public update menu-images" ON storage.objects;
DROP POLICY "Public delete menu-images" ON storage.objects;
CREATE POLICY "Admin insert menu-images" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'menu-images' AND (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admin update menu-images" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'menu-images' AND (select public.has_role((select auth.uid()), 'admin')))
  WITH CHECK (bucket_id = 'menu-images' AND (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admin delete menu-images" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'menu-images' AND (select public.has_role((select auth.uid()), 'admin')));