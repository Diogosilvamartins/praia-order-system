import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type MenuCategory = "bebidas" | "drinks" | "petiscos" | "pratos" | "sobremesas" | "hamburgueres" | "pizzas" | "sorvetes" | "doces" | "bolos";

export type DbMenuItem = {
  id: string;
  name: string;
  description: string;
  price: number;
  category: MenuCategory;
  image: string | null;
  available: boolean;
  created_at: string;
  updated_at: string;
};

export type MenuItemInput = {
  name: string;
  description: string;
  price: number;
  category: MenuCategory;
  image?: string | null;
  available?: boolean;
};

export function useMenuItems() {
  const queryClient = useQueryClient();

  const { data: menuItems = [], isLoading } = useQuery({
    queryKey: ["menu-items"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("menu_items")
        .select("*")
        .order("category")
        .order("name");
      if (error) throw error;
      return data as DbMenuItem[];
    },
  });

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
      const { error } = await supabase
        .from("menu_items")
        .insert({
          name: input.name,
          description: input.description,
          price: input.price,
          category: input.category,
          image: input.image ?? null,
          available: input.available ?? true,
        });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["menu-items"] }),
  });

  const updateItem = useMutation({
    mutationFn: async ({ id, ...input }: MenuItemInput & { id: string }) => {
      const { error } = await supabase
        .from("menu_items")
        .update({
          name: input.name,
          description: input.description,
          price: input.price,
          category: input.category,
          image: input.image ?? null,
          available: input.available,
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

  return { menuItems, isLoading, toggleAvailability, createItem, updateItem, deleteItem };
}
