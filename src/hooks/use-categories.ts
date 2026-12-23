import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";

export type PreparationArea = "cozinha" | "balcao";

export type Category = {
  id: string;
  tenant_id: string;
  name: string;
  emoji: string;
  preparation_area: PreparationArea;
  display_order: number;
  is_active: boolean;
};

export type CategoryInput = {
  name: string;
  emoji: string;
  preparation_area: PreparationArea;
};

/** Troca um item de lugar com o vizinho; fora dos limites, a lista volta igual. */
export function moveInList<T>(list: T[], item: T, direction: -1 | 1): T[] {
  const from = list.indexOf(item);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function useCategories() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["categories"] });
    queryClient.invalidateQueries({ queryKey: ["menu-items"] });
    queryClient.invalidateQueries({ queryKey: ["orders"] });
  };

  const { data: categories = [], isLoading } = useQuery({
    queryKey: ["categories", tenantId],
    queryFn: async () => {
      let query = supabase.from("categories").select("id, tenant_id, name, emoji, preparation_area, display_order, is_active");
      if (tenantId) query = query.eq("tenant_id", tenantId);
      const { data, error } = await query
        .order("display_order")
        .order("name");
      if (error) throw error;
      return data as Category[];
    },
  });

  const createCategory = useMutation({
    mutationFn: async (input: CategoryInput) => {
      if (!tenantId) throw new Error("Sem estabelecimento ativo");
      const tenant_id = tenantId;
      const display_order = categories.reduce((max, c) => Math.max(max, c.display_order), 0) + 1;
      const { error } = await supabase.from("categories").insert({ ...input, tenant_id, display_order });
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  const updateCategory = useMutation({
    mutationFn: async ({ id, ...input }: CategoryInput & { id: string }) => {
      const { error } = await supabase.from("categories").update(input).eq("id", id);
      if (error) throw error;
      // Os itens seguem a área de preparo da categoria (Cozinha ou Balcão).
      const { error: itemsError } = await supabase
        .from("menu_items")
        .update({ preparation_area: input.preparation_area })
        .eq("category_id", id);
      if (itemsError) throw itemsError;
    },
    onSuccess: refresh,
  });

  const setCategoryActive = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase.from("categories").update({ is_active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  /** Sobe ou desce uma categoria e regrava a ordem das que mudaram de posição. */
  const moveCategory = useMutation({
    mutationFn: async ({ id, direction }: { id: string; direction: -1 | 1 }) => {
      const order = moveInList(categories.map((c) => c.id), id, direction);
      const changed = order
        .map((categoryId, index) => ({ categoryId, display_order: index + 1 }))
        .filter((o) => categories.find((c) => c.id === o.categoryId)?.display_order !== o.display_order);
      const results = await Promise.all(
        changed.map((o) =>
          supabase.from("categories").update({ display_order: o.display_order }).eq("id", o.categoryId),
        ),
      );
      const failed = results.find((r) => r.error);
      if (failed?.error) throw failed.error;
    },
    onSuccess: refresh,
  });

  const deleteCategory = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("categories").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  return { categories, isLoading, createCategory, updateCategory, setCategoryActive, moveCategory, deleteCategory };
}
