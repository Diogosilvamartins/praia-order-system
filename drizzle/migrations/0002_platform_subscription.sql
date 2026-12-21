CREATE TABLE public.platform_subscription (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  stripe_customer_id text,
  stripe_subscription_id text,
  status text NOT NULL DEFAULT 'sem_assinatura',
  overdue_count integer NOT NULL DEFAULT 0,
  blocked boolean NOT NULL DEFAULT false,
  next_due_at timestamptz,
  checked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.platform_subscription TO service_role;
ALTER TABLE public.platform_subscription ENABLE ROW LEVEL SECURITY;
INSERT INTO public.platform_subscription (id) VALUES (true);