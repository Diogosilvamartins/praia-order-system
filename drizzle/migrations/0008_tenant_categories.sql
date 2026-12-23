CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  emoji text NOT NULL DEFAULT '🍴',
  preparation_area text NOT NULL DEFAULT 'cozinha' CHECK (preparation_area IN ('cozinha','balcao')),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.categories TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories TO authenticated;
GRANT ALL ON public.categories TO service_role;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX categories_tenant_name_key ON public.categories (tenant_id, lower(name));
CREATE INDEX categories_tenant_order_idx ON public.categories (tenant_id, sort_order);

CREATE POLICY "Public read categories" ON public.categories FOR SELECT TO anon USING (true);
CREATE POLICY "Signed-in read categories" ON public.categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admin can insert categories" ON public.categories FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admin can update categories" ON public.categories FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admin can delete categories" ON public.categories FOR DELETE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Tenant isolation" ON public.categories AS RESTRICTIVE FOR ALL TO authenticated
  USING (tenant_id IN (SELECT public.get_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.get_user_tenant_ids()));

CREATE TRIGGER categories_updated_at BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

INSERT INTO public.categories (tenant_id, name, emoji, preparation_area, sort_order)
SELECT t.id, v.name, v.emoji, v.area, v.ord
FROM public.tenants t
CROSS JOIN (VALUES
  ('Bebidas','🥤','balcao',1),
  ('Drinks','🍹','balcao',2),
  ('Petiscos','🍤','cozinha',3),
  ('Hambúrgueres','🍔','cozinha',4),
  ('Pizzas','🍕','cozinha',5),
  ('Pratos','🍽️','cozinha',6),
  ('Sobremesas','🍨','balcao',7),
  ('Sorvetes','🍦','balcao',8),
  ('Doces','🍫','balcao',9),
  ('Bolos','🎂','balcao',10)
) AS v(name, emoji, area, ord);

ALTER TABLE public.menu_items ADD COLUMN category_id uuid REFERENCES public.categories(id) ON DELETE RESTRICT;

UPDATE public.menu_items m
SET category_id = c.id
FROM public.categories c
JOIN (VALUES
  ('bebidas','Bebidas'),('drinks','Drinks'),('petiscos','Petiscos'),('hamburgueres','Hambúrgueres'),
  ('pizzas','Pizzas'),('pratos','Pratos'),('sobremesas','Sobremesas'),('sorvetes','Sorvetes'),
  ('doces','Doces'),('bolos','Bolos')
) AS map(slug, name) ON map.name = c.name
WHERE c.tenant_id = m.tenant_id AND map.slug = m.category::text;

CREATE INDEX menu_items_tenant_category_id_idx ON public.menu_items (tenant_id, category_id);

ALTER TABLE public.menu_items ALTER COLUMN category SET DEFAULT 'pratos';
COMMENT ON COLUMN public.menu_items.category IS 'DEPRECATED: replaced by category_id (public.categories, per tenant)';