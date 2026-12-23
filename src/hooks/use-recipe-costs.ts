import { useQuery } from "@tanstack/react-query";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { useMemo } from "react";

/**
 * Fetches all recipe_items with ingredient costs and returns
 * a map of menu_item_id -> total cost per unit.
 */
export function useRecipeCosts() {
  const { tenantId } = useTenant();
  const { data: recipeItems = [] } = useQuery({
    queryKey: ["recipe-costs", tenantId],
    queryFn: async () => {
      let query = supabase.from("recipe_items").select("menu_item_id, quantity_used, ingredients(cost_per_unit)");
      if (tenantId) query = query.eq("tenant_id", tenantId);
      const { data, error } = await query;
      if (error) throw error;
      return data as { menu_item_id: string; quantity_used: number; ingredients: { cost_per_unit: number } | null }[];
    },
    staleTime: 60_000,
  });

  const costByMenuItem = useMemo(() => {
    const map: Record<string, number> = {};
    for (const ri of recipeItems) {
      const cost = (ri.ingredients?.cost_per_unit ?? 0) * ri.quantity_used;
      map[ri.menu_item_id] = (map[ri.menu_item_id] || 0) + cost;
    }
    return map;
  }, [recipeItems]);

  return { costByMenuItem };
}
