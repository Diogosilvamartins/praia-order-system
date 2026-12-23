import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Linha da ficha técnica em edição: insumo cadastrado ou custo avulso. */
export type RecipeRow = {
  key: string;
  ingredient_id: string | null;
  custom_name: string | null;
  quantity: string;
  unit_cost: number;
};

export type ProductCosts = { rows: RecipeRow[]; targetCmv: string };

export const DEFAULT_TARGET_CMV = "30";

export const rowTotal = (row: RecipeRow) => (Number(row.quantity) || 0) * row.unit_cost;

/** Ficha técnica e meta de CMV salvas de um produto (só dono e gerente leem). */
export function useProductCosts(productId: string | null) {
  return useQuery({
    queryKey: ["product-costs", productId],
    enabled: !!productId,
    staleTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<ProductCosts> => {
      const [items, pricing] = await Promise.all([
        supabase.from("product_ingredients").select("id, ingredient_id, custom_name, quantity, unit_cost").eq("product_id", productId!).order("created_at"),
        supabase.from("product_pricing").select("target_cmv_percent").eq("product_id", productId!).maybeSingle(),
      ]);
      if (items.error) throw items.error;
      if (pricing.error) throw pricing.error;
      return {
        rows: items.data.map((r) => ({
          key: r.id, ingredient_id: r.ingredient_id, custom_name: r.custom_name,
          quantity: String(Number(r.quantity)), unit_cost: Number(r.unit_cost),
        })),
        targetCmv: pricing.data ? String(Number(pricing.data.target_cmv_percent)) : DEFAULT_TARGET_CMV,
      };
    },
  });
}

export async function saveProductCosts(productId: string, costs: ProductCosts) {
  const target = Number(costs.targetCmv.replace(",", "."));
  const { error } = await supabase.rpc("save_product_recipe", {
    _product_id: productId,
    _items: costs.rows.map((r) => ({
      ingredient_id: r.ingredient_id,
      custom_name: r.custom_name,
      quantity: Number(r.quantity),
      unit_cost: r.unit_cost,
    })),
    _target_cmv_percent: target > 0 && target <= 100 ? target : null,
  });
  if (error) throw error;
}
