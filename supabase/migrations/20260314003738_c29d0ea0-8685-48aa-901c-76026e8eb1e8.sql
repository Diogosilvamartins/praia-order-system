-- Cash sessions (abertura/fechamento de caixa)
CREATE TABLE public.cash_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opened_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  closed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  opening_amount numeric NOT NULL DEFAULT 0,
  closing_amount numeric,
  expected_amount numeric,
  status text NOT NULL DEFAULT 'open',
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  notes text
);

ALTER TABLE public.cash_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin and caixa can read cash_sessions" ON public.cash_sessions
  FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'caixa'));

CREATE POLICY "Admin and caixa can insert cash_sessions" ON public.cash_sessions
  FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'caixa'));

CREATE POLICY "Admin and caixa can update cash_sessions" ON public.cash_sessions
  FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'caixa'));

-- Cash movements (sangrias, suprimentos, vendas)
CREATE TABLE public.cash_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.cash_sessions(id) ON DELETE CASCADE,
  type text NOT NULL,
  amount numeric NOT NULL,
  payment_method text NOT NULL DEFAULT 'dinheiro',
  description text,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cash_movements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin and caixa can read cash_movements" ON public.cash_movements
  FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'caixa'));

CREATE POLICY "Admin and caixa can insert cash_movements" ON public.cash_movements
  FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'caixa'));

-- Add payment_method to orders for PDV
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_method text DEFAULT 'dinheiro';