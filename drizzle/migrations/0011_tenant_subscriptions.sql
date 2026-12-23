CREATE TABLE public.tenant_subscriptions (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  stripe_customer_id text,
  stripe_subscription_id text,
  status text NOT NULL DEFAULT 'sem_assinatura',
  overdue_count integer NOT NULL DEFAULT 0,
  blocked boolean NOT NULL DEFAULT false,
  next_due_at timestamptz,
  checked_at timestamptz,
  pix_paid_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.tenant_subscriptions TO service_role;
ALTER TABLE public.tenant_subscriptions ENABLE ROW LEVEL SECURITY;

INSERT INTO public.tenant_subscriptions (tenant_id, stripe_customer_id, stripe_subscription_id, status, overdue_count, blocked, next_due_at, pix_paid_until)
SELECT t.id, p.stripe_customer_id, p.stripe_subscription_id, p.status, p.overdue_count, p.blocked, p.next_due_at, p.pix_paid_until
FROM public.platform_subscription p
CROSS JOIN LATERAL (SELECT id FROM public.tenants ORDER BY created_at LIMIT 1) t;

COMMENT ON TABLE public.platform_subscription IS 'DEPRECATED: replaced by tenant_subscriptions (one row per establishment)';