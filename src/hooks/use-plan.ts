import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "./useTenant";
import { aiUsesLeft, effectivePlanId, planAllows, type PlanFeature, type PlanId } from "../../supabase/functions/subscription/rules";

export interface Plan {
  id: PlanId;
  name: string;
  description: string;
  price_cents: number;
  has_ai: boolean;
  has_instagram: boolean;
  has_stock: boolean;
  has_fiscal: boolean;
  ai_monthly_limit: number;
}

export function usePlans() {
  return useQuery({
    queryKey: ["plans"],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from("plans")
        .select("id, name, description, price_cents, has_ai, has_instagram, has_stock, has_fiscal, ai_monthly_limit")
        .order("sort_order");
      if (error) throw error;
      return data as Plan[];
    },
  });
}

/** Plano do estabelecimento em uso e o que ele libera. No período grátis vale o plano completo. */
export function usePlan() {
  const { activeTenant, isLoading: tenantLoading } = useTenant();
  const { data: plans = [], isLoading } = usePlans();
  const planId = effectivePlanId(activeTenant?.plan_tier);
  const plan = plans.find((p) => p.id === planId) ?? null;
  return {
    plans,
    plan,
    planId,
    /** Sem plano pago ainda (período grátis). */
    isTrial: !!activeTenant && !activeTenant.plan_tier,
    isLoading: isLoading || tenantLoading,
    has: (feature: PlanFeature) => planAllows(plan, feature),
  };
}

/** Usos de IA do mês no estabelecimento em uso (só dono e gerente). */
export function useAiUsage(enabled = true) {
  const { tenantId } = useTenant();
  const { plan } = usePlan();
  const query = useQuery({
    queryKey: ["ai-usage", tenantId],
    enabled: enabled && !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_ai_usage", { _tenant_id: tenantId! });
      if (error) throw error;
      return data as { used: number; limit: number };
    },
  });
  const used = query.data?.used ?? 0;
  return {
    used,
    limit: query.data ? query.data.limit : null,
    left: query.data ? aiUsesLeft(plan, used) : null,
    refetch: query.refetch,
  };
}
