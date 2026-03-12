import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type DbMenuItem = {
  id: string;
  name: string;
  description: string;
  price: number;
  category: "bebidas" | "drinks" | "petiscos" | "pratos" | "sobremesas" | "hamburgueres" | "pizzas" | "sorvetes" | "doces" | "bolos";
  image: string | null;
  available: boolean;
  created_at: string;
  updated_at: string;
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

  return { menuItems, isLoading, toggleAvailability };
}
