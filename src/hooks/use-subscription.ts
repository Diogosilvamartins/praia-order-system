import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import { useTenant } from "./useTenant";

export interface SubscriptionInfo {
  enabled: boolean;
  blocked: boolean;
  status?: "sem_assinatura" | "teste" | "teste_encerrado" | "em_dia" | "atrasada" | "bloqueada";
  overdueCount?: number;
  nextDueAt?: string | null;
  priceCents?: number;
  /** Ciclo da assinatura em vigor. */
  billingCycle?: "monthly" | "annual";
  hasCardSubscription?: boolean;
  /** A mensalidade pode ser paga pelo Mercado Pago. */
  mercadoPago?: boolean;
  overdueInvoices?: { amount: number; due: number | null; url: string | null }[];
}

export function useSubscription() {
  const { user } = useAuth();
  // A mensalidade é do estabelecimento em uso (o da mesa/cardápio nas telas do cliente)
  const { tenantId } = useTenant();
  return useQuery<SubscriptionInfo>({
    queryKey: ["subscription-status", user?.id ?? "anon", tenantId],
    refetchInterval: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("subscription", { body: { action: "status", ...(tenantId ? { tenant_id: tenantId } : {}) } });
      // Se a consulta falhar, não bloqueia o restaurante por engano.
      if (error || !data) return { enabled: false, blocked: false };
      return data as SubscriptionInfo;
    },
  });
}
