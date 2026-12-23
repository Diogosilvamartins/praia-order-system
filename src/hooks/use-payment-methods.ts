import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { useMercadoPagoOnline } from "@/hooks/use-mercadopago";

export type PaymentMethods = { pix: boolean; card: boolean; cash: boolean };

/**
 * Meios de pagamento ligados no estabelecimento em uso (o da mesa ou do cardápio nas telas do cliente).
 * Pix e cartão são sempre pelo Mercado Pago; enquanto não carrega, nenhum pagamento aparece.
 */
export function usePaymentMethods(): PaymentMethods & { isLoading: boolean } {
  const { tenantId } = useTenant();
  const online = useMercadoPagoOnline();
  const { data, isLoading } = useQuery({
    queryKey: ["payment-methods", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_tenant_payment_methods", { _tenant_id: tenantId! });
      if (error) throw error;
      return !!(data as Record<string, boolean> | null)?.accepts_cash_or_pos;
    },
  });
  return { pix: online, card: online, cash: !!data, isLoading };
}
