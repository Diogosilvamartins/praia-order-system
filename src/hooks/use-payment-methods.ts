import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";

export type PaymentMethods = { pix: boolean; card: boolean; cash: boolean };

/** Enquanto não carrega, nenhum pagamento online aparece. */
const NONE: PaymentMethods = { pix: false, card: false, cash: false };

/** Meios de pagamento ligados no estabelecimento em uso (o da mesa ou do cardápio nas telas do cliente). */
export function usePaymentMethods(): PaymentMethods & { isLoading: boolean } {
  const { tenantId } = useTenant();
  const { data, isLoading } = useQuery({
    queryKey: ["payment-methods", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_tenant_payment_methods", { _tenant_id: tenantId! });
      if (error) throw error;
      const flags = (data ?? {}) as Record<string, boolean>;
      return {
        pix: !!flags.accepts_pix_infinitepay,
        card: !!flags.accepts_card_stripe,
        cash: !!flags.accepts_cash_or_pos,
      } satisfies PaymentMethods;
    },
  });
  return { ...(data ?? NONE), isLoading };
}
