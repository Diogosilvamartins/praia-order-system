
-- Track which guests share an order item
-- When an item is split, all participating guests get an entry here
-- Cost per guest = item total / count of entries for that item
CREATE TABLE public.order_item_splits (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  order_item_id UUID NOT NULL REFERENCES public.order_items(id) ON DELETE CASCADE,
  guest_id UUID NOT NULL REFERENCES public.table_guests(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(order_item_id, guest_id)
);

ALTER TABLE public.order_item_splits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read order_item_splits" ON public.order_item_splits FOR SELECT TO public USING (true);
CREATE POLICY "Allow public insert order_item_splits" ON public.order_item_splits FOR INSERT TO public WITH CHECK (true);
CREATE POLICY "Allow public delete order_item_splits" ON public.order_item_splits FOR DELETE TO public USING (true);

ALTER PUBLICATION supabase_realtime ADD TABLE public.order_item_splits;
