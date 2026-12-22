DROP POLICY "Admin can insert app_settings" ON public.app_settings;
CREATE POLICY "Admin can insert app_settings" ON public.app_settings FOR INSERT TO authenticated
WITH CHECK ((select public.has_role((select auth.uid()), 'admin')) AND (key <> 'subscription_price_cents' OR (select public.has_role((select auth.uid()), 'owner'))));

DROP POLICY "Admin can update app_settings" ON public.app_settings;
CREATE POLICY "Admin can update app_settings" ON public.app_settings FOR UPDATE TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin')) AND (key <> 'subscription_price_cents' OR (select public.has_role((select auth.uid()), 'owner'))))
WITH CHECK ((select public.has_role((select auth.uid()), 'admin')) AND (key <> 'subscription_price_cents' OR (select public.has_role((select auth.uid()), 'owner'))));

DROP POLICY "Admins can insert roles" ON public.user_roles;
CREATE POLICY "Admins can insert roles" ON public.user_roles FOR INSERT TO authenticated
WITH CHECK ((select public.has_role((select auth.uid()), 'owner')) OR ((select public.has_role((select auth.uid()), 'admin')) AND role <> 'owner'));

DROP POLICY "Admins can delete roles" ON public.user_roles;
CREATE POLICY "Admins can delete roles" ON public.user_roles FOR DELETE TO authenticated
USING ((select public.has_role((select auth.uid()), 'owner')) OR ((select public.has_role((select auth.uid()), 'admin')) AND NOT public.has_role(user_id, 'owner')));