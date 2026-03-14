-- Tables management
CREATE TABLE public.tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  capacity integer NOT NULL DEFAULT 4,
  status text NOT NULL DEFAULT 'free',
  current_order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  position_x integer NOT NULL DEFAULT 0,
  position_y integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tables ENABLE ROW LEVEL SECURITY;

-- Public read (for menu/customer facing too)
CREATE POLICY "Allow public read tables" ON public.tables
  FOR SELECT USING (true);

-- Only admin/caixa/garcom can modify
CREATE POLICY "Authenticated can insert tables" ON public.tables
  FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'));

CREATE POLICY "Authenticated can update tables" ON public.tables
  FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'caixa') OR has_role(auth.uid(), 'garcom'));

CREATE POLICY "Admin can delete tables" ON public.tables
  FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin'));

-- Enable realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.tables;

-- Trigger for updated_at
CREATE TRIGGER update_tables_updated_at
  BEFORE UPDATE ON public.tables
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();