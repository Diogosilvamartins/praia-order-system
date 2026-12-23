DROP POLICY "Signed-in read categories" ON public.categories;
CREATE POLICY "Members read their categories" ON public.categories FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.get_user_tenant_ids()));