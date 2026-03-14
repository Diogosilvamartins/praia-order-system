
ALTER TABLE public.tables ADD COLUMN assigned_waiter_id UUID DEFAULT NULL;

ALTER TABLE public.waiter_calls ADD COLUMN assigned_waiter_id UUID DEFAULT NULL;
