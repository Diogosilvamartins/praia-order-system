import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type PreparationArea = "cozinha" | "balcao";

export type Category = {
  id: string;
  tenant_id: string;
  name: string;
  emoji: string;
  preparation_area: PreparationArea;
  sort_order: number;
};

export type CategoryInput = {
  name: string;
  emoji: string;
  preparation_area: PreparationArea;
};

/** Estabelecimento do usuário logado; novas categorias são sempre gravadas nele. */
async function getMyTenantId(): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Sessão expirada");
  const { data, error } = await supabase
    .from("tenant_members")
    .select("tenant_id")
    .eq("user_id", auth.user.id)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Usuário sem estabelecimento");
  return data.tenant_id;
}

export function useCategories() {
  const queryClient = useQueryClient();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["categories"] });
    queryClient.invalidateQueries({ queryKey: ["menu-items"] });
    queryClient.invalidateQueries({ queryKey: ["orders"] });
  };

  const { data: categories = [], isLoading } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("categories")
        .select("id, tenant_id, name, emoji, preparation_area, sort_order")
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return data as Category[];
    },
  });

  const createCategory = useMutation({
    mutationFn: async (input: CategoryInput) => {
      const tenant_id = await getMyTenantId();
      const sort_order = categories.reduce((max, c) => Math.max(max, c.sort_order), 0) + 1;
      const { error } = await supabase.from("categories").insert({ ...input, tenant_id, sort_order });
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

  const deleteCategory = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("categories").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  return { categories, isLoading, createCategory, updateCategory, deleteCategory };
}
