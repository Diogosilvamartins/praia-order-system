DROP POLICY "Admins add tenant members" ON public.tenant_members;
CREATE POLICY "Admins add tenant members" ON public.tenant_members
FOR INSERT TO authenticated
WITH CHECK (
  (SELECT public.has_role((SELECT auth.uid()), 'owner'::public.app_role))
  OR tenant_id IN (SELECT public.owner_tenant_ids())
  OR (
    role <> 'owner'
    AND (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
    AND tenant_id IN (SELECT public.admin_tenant_ids())
  )
);