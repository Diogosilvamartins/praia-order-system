import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";

/** O estabelecimento em uso recebe pagamento online pelo Mercado Pago? */
export function useMercadoPagoOnline(): boolean {
  const { tenantId } = useTenant();
  const { data } = useQuery({
    queryKey: ["mercadopago-online", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_tenant_mercadopago", { _tenant_id: tenantId! });
      if (error) throw error;
      return !!(data as { enabled?: boolean } | null)?.enabled;
    },
  });
  return !!data;
}
