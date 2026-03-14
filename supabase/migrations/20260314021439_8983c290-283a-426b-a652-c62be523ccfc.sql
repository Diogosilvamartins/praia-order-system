
ALTER TABLE public.menu_items ADD COLUMN preparation_area TEXT NOT NULL DEFAULT 'balcao';
COMMENT ON COLUMN public.menu_items.preparation_area IS 'Where this item is prepared: balcao or cozinha';

UPDATE public.menu_items SET preparation_area = 'cozinha' WHERE category IN ('petiscos', 'pratos', 'hamburgueres', 'pizzas');
UPDATE public.menu_items SET preparation_area = 'balcao' WHERE category IN ('bebidas', 'drinks', 'sobremesas', 'sorvetes', 'doces', 'bolos');
