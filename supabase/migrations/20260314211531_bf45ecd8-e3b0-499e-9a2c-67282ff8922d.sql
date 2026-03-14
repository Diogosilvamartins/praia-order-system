
-- Ingredients / stock table
CREATE TABLE public.ingredients (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'un',
  cost_per_unit NUMERIC NOT NULL DEFAULT 0,
  stock_quantity NUMERIC NOT NULL DEFAULT 0,
  min_stock NUMERIC NOT NULL DEFAULT 0,
  expiry_date DATE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Recipe items: links menu_items to ingredients
CREATE TABLE public.recipe_items (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  menu_item_id UUID NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  quantity_used NUMERIC NOT NULL DEFAULT 1,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(menu_item_id, ingredient_id)
);

-- Enable RLS
ALTER TABLE public.ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_items ENABLE ROW LEVEL SECURITY;

-- RLS policies for ingredients (authenticated staff can manage, public can read)
CREATE POLICY "Allow public read ingredients" ON public.ingredients FOR SELECT TO public USING (true);
CREATE POLICY "Authenticated can insert ingredients" ON public.ingredients FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated can update ingredients" ON public.ingredients FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated can delete ingredients" ON public.ingredients FOR DELETE TO authenticated USING (true);

-- RLS policies for recipe_items
CREATE POLICY "Allow public read recipe_items" ON public.recipe_items FOR SELECT TO public USING (true);
CREATE POLICY "Authenticated can insert recipe_items" ON public.recipe_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated can update recipe_items" ON public.recipe_items FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated can delete recipe_items" ON public.recipe_items FOR DELETE TO authenticated USING (true);

-- Enable realtime for stock updates
ALTER PUBLICATION supabase_realtime ADD TABLE public.ingredients;
