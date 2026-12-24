import { useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import type { PreparationArea } from "@/hooks/use-categories";

export type DbMenuItem = {
  id: string;
  name: string;
  description: string;
  price: number;
  /** Nome da categoria do estabelecimento (para exibir e agrupar). */
  category: string;
  category_id: string | null;
  category_emoji: string;
  category_order: number;
  /** Categoria desativada: o item some do cardápio de venda. */
  category_active: boolean;
  image: string | null;
  available: boolean;
  allows_meat_doneness: boolean;
  preparation_area: PreparationArea;
  created_at: string;
  updated_at: string;
};

export type MenuItemInput = {
  name: string;
  description: string;
  price: number;
  category_id: string;
  image?: string | null;
  available?: boolean;
  allows_meat_doneness?: boolean;
  preparation_area: PreparationArea;
};

async function getCategory(id: string) {
  const { data, error } = await supabase
    .from("categories")
    .select("tenant_id, preparation_area")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data;
}

export function useMenuItems() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();

  const { data: menuItems = [], isLoading } = useQuery({
    queryKey: ["menu-items", tenantId],
    queryFn: async () => {
      let query = supabase.from("menu_items").select("*, categories(name, emoji, display_order, is_active)");
      if (tenantId) query = query.eq("tenant_id", tenantId);
      const { data, error } = await query.order("name");
      if (error) throw error;
      return (data as any[])
        .map(({ categories, ...mi }) => ({
          ...mi,
          category: categories?.name ?? "Outros",
          category_emoji: categories?.emoji ?? "🍴",
          category_order: categories?.display_order ?? 9999,
          category_active: categories?.is_active ?? true,
        }))
        .sort((a, b) => a.category_order - b.category_order || a.name.localeCompare(b.name)) as DbMenuItem[];
    },
  });

  /** Categorias que têm itens, na ordem do estabelecimento. */
  const menuCategories = useMemo(() => {
    const seen = new Map<string, { name: string; emoji: string }>();
    menuItems.forEach((mi) => {
      if (!seen.has(mi.category)) seen.set(mi.category, { name: mi.category, emoji: mi.category_emoji });
    });
    return [...seen.values()];
  }, [menuItems]);

  /** Nome da categoria -> "emoji Nome". */
  const categoryLabels = useMemo(
    () => Object.fromEntries(menuCategories.map((c) => [c.name, `${c.emoji} ${c.name}`])) as Record<string, string>,
    [menuCategories]
  );

  const toggleAvailability = useMutation({
    mutationFn: async ({ id, available }: { id: string; available: boolean }) => {
      const { error } = await supabase
        .from("menu_items")
        .update({ available })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["menu-items"] }),
  });

  const createItem = useMutation({
    mutationFn: async (input: MenuItemInput) => {
      const cat = await getCategory(input.category_id);
      const { data, error } = await supabase
        .from("menu_items")
        .insert({
          name: input.name,
          description: input.description,
          price: input.price,
          category_id: input.category_id,
          tenant_id: cat.tenant_id,
          preparation_area: input.preparation_area,
          image: input.image ?? null,
          available: input.available ?? true,
          allows_meat_doneness: input.allows_meat_doneness ?? false,
        })
        .select("id")
        .single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["menu-items"] }),
  });

  const updateItem = useMutation({
    mutationFn: async ({ id, ...input }: MenuItemInput & { id: string }) => {
      const cat = await getCategory(input.category_id);
      const { error } = await supabase
        .from("menu_items")
        .update({
          name: input.name,
          description: input.description,
          price: input.price,
          category_id: input.category_id,
          preparation_area: input.preparation_area,
          image: input.image ?? null,
          available: input.available,
          allows_meat_doneness: input.allows_meat_doneness,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["menu-items"] }),
  });

  const deleteItem = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("menu_items")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["menu-items"] }),
  });

  return { menuItems, menuCategories, categoryLabels, isLoading, toggleAvailability, createItem, updateItem, deleteItem };
}
