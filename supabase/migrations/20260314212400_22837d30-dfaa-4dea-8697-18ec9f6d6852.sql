
-- Function to deduct ingredient stock when order items are inserted
CREATE OR REPLACE FUNCTION public.deduct_stock_on_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- For each recipe ingredient of the ordered menu item, reduce stock
  UPDATE public.ingredients
  SET stock_quantity = stock_quantity - (ri.quantity_used * NEW.quantity),
      updated_at = now()
  FROM public.recipe_items ri
  WHERE ri.menu_item_id = NEW.menu_item_id
    AND ri.ingredient_id = ingredients.id;
  
  RETURN NEW;
END;
$$;

-- Trigger on order_items insert
CREATE TRIGGER trg_deduct_stock
AFTER INSERT ON public.order_items
FOR EACH ROW
EXECUTE FUNCTION public.deduct_stock_on_order();
