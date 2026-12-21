CREATE TABLE public.infinitepay_payments (
  order_nsu uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  handle text NOT NULL,
  amount_cents integer NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  order_id uuid,
  transaction_nsu text,
  slug text,
  capture_method text,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.infinitepay_payments TO service_role;
ALTER TABLE public.infinitepay_payments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.platform_subscription ADD COLUMN pix_paid_until timestamptz;

DROP POLICY "Read public settings" ON public.app_settings;
CREATE POLICY "Read public settings" ON public.app_settings FOR SELECT TO anon, authenticated
USING (
  (key = ANY (ARRAY['whatsapp_number'::text, 'delivery_fee'::text, 'store_name'::text, 'store_cnpj'::text, 'waiter_call_mode'::text, 'infinitepay_handle'::text]))
  OR ((key <> 'stripe_webhook_secret'::text) AND (SELECT public.is_staff()))
);