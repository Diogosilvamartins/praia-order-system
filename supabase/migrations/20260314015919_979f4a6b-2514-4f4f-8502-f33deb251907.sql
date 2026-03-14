
CREATE TABLE public.waiter_calls (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  table_id UUID NOT NULL REFERENCES public.tables(id) ON DELETE CASCADE,
  table_name TEXT NOT NULL,
  guest_id UUID REFERENCES public.table_guests(id) ON DELETE SET NULL,
  guest_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  resolved_at TIMESTAMP WITH TIME ZONE
);

ALTER TABLE public.waiter_calls ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public insert waiter_calls" ON public.waiter_calls FOR INSERT TO public WITH CHECK (true);
CREATE POLICY "Allow public read waiter_calls" ON public.waiter_calls FOR SELECT TO public USING (true);
CREATE POLICY "Allow public update waiter_calls" ON public.waiter_calls FOR UPDATE TO public USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete waiter_calls" ON public.waiter_calls FOR DELETE TO public USING (true);

ALTER PUBLICATION supabase_realtime ADD TABLE public.waiter_calls;
