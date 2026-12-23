import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { useEffect } from "react";

export type Ingredient = {
  id: string;
  name: string;
  unit: string;
  cost_per_unit: number;
  stock_quantity: number;
  min_stock: number;
  expiry_date: string | null;
  created_at: string;
  updated_at: string;
};

export function useIngredients() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();

  const { data: ingredients = [], isLoading } = useQuery({
    queryKey: ["ingredients", tenantId],
    queryFn: async () => {
      let query = supabase.from("ingredients").select("*");
      if (tenantId) query = query.eq("tenant_id", tenantId);
      const { data, error } = await query.order("name");
      if (error) throw error;
      return data as Ingredient[];
    },
  });

  // Realtime
  useEffect(() => {
    const channel = supabase
      .channel("ingredients-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "ingredients" }, () => {
        queryClient.invalidateQueries({ queryKey: ["ingredients"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [queryClient]);

  const createIngredient = useMutation({
    mutationFn: async (data: Omit<Ingredient, "id" | "created_at" | "updated_at">) => {
      const { error } = await supabase.from("ingredients").insert({ ...data, ...(tenantId ? { tenant_id: tenantId } : {}) } as any);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ingredients"] }),
  });

  const updateIngredient = useMutation({
    mutationFn: async ({ id, ...data }: Partial<Ingredient> & { id: string }) => {
      const { error } = await supabase.from("ingredients").update(data as any).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ingredients"] }),
  });

  const deleteIngredient = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("ingredients").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ingredients"] }),
  });

  return { ingredients, isLoading, createIngredient, updateIngredient, deleteIngredient };
}
