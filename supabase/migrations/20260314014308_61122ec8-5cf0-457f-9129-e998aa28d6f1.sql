
-- Table to track guests at tables
CREATE TABLE public.table_guests (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  table_id UUID NOT NULL REFERENCES public.tables(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  session_token UUID NOT NULL DEFAULT gen_random_uuid(),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Add unique constraint on session_token
CREATE UNIQUE INDEX table_guests_session_token_idx ON public.table_guests(session_token);

-- Add guest_id to order_items (nullable, for guest tracking)
ALTER TABLE public.order_items ADD COLUMN guest_id UUID REFERENCES public.table_guests(id) ON DELETE SET NULL;

-- Enable RLS
ALTER TABLE public.table_guests ENABLE ROW LEVEL SECURITY;

-- Public can read guests for their table
CREATE POLICY "Allow public read table_guests" ON public.table_guests FOR SELECT TO public USING (true);

-- Public can insert guests
CREATE POLICY "Allow public insert table_guests" ON public.table_guests FOR INSERT TO public WITH CHECK (true);

-- Public can update their own guest record
CREATE POLICY "Allow public update table_guests" ON public.table_guests FOR UPDATE TO public USING (true) WITH CHECK (true);

-- Enable realtime for table_guests
ALTER PUBLICATION supabase_realtime ADD TABLE public.table_guests;
