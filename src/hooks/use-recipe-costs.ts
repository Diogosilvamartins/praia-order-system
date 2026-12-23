import { useQuery } from "@tanstack/react-query";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { useMemo } from "react";

/** Custo por unidade de cada produto (da ficha técnica): menu_item_id -> custo. */
export function useRecipeCosts() {
  const { tenantId } = useTenant();
  const { data: rows = [] } = useQuery({
    queryKey: ["recipe-costs", tenantId],
    queryFn: async () => {
      let query = supabase.from("product_pricing").select("product_id, cost_price");
      if (tenantId) query = query.eq("tenant_id", tenantId);
      const { data, error } = await query.limit(1000);
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });

  const costByMenuItem = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of rows) map[row.product_id] = Number(row.cost_price);
    return map;
  }, [rows]);

  return { costByMenuItem };
}
