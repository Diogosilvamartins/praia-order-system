ALTER TABLE public.orders ALTER COLUMN payment_method DROP DEFAULT;
COMMENT ON COLUMN public.orders.payment_method IS 'NULL = not paid yet; set only when a payment is confirmed';