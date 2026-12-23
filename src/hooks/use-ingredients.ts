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

export type RecipeItem = {
  id: string;
  menu_item_id: string;
  ingredient_id: string;
  quantity_used: number;
  ingredients?: Ingredient;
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

export function useRecipeItems(menuItemId: string | null) {
  const queryClient = useQueryClient();

  const { data: recipeItems = [], isLoading } = useQuery({
    queryKey: ["recipe-items", menuItemId],
    enabled: !!menuItemId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("recipe_items")
        .select("*, ingredients(*)")
        .eq("menu_item_id", menuItemId!);
      if (error) throw error;
      return data as RecipeItem[];
    },
  });

  const addRecipeItem = useMutation({
    mutationFn: async (data: { menu_item_id: string; ingredient_id: string; quantity_used: number }) => {
      const { error } = await supabase.from("recipe_items").insert(data as any);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["recipe-items", menuItemId] }),
  });

  const updateRecipeItem = useMutation({
    mutationFn: async ({ id, quantity_used }: { id: string; quantity_used: number }) => {
      const { error } = await supabase.from("recipe_items").update({ quantity_used } as any).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["recipe-items", menuItemId] }),
  });

  const removeRecipeItem = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("recipe_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["recipe-items", menuItemId] }),
  });

  const totalCost = recipeItems.reduce((sum, ri) => {
    const cost = ri.ingredients?.cost_per_unit ?? 0;
    return sum + cost * ri.quantity_used;
  }, 0);

  return { recipeItems, isLoading, totalCost, addRecipeItem, updateRecipeItem, removeRecipeItem };
}
