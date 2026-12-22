import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";

// owner = dono do sistema (desenvolvedor); admin = dono do restaurante
export type AppRole = "owner" | "admin" | "caixa" | "garcom";

export function useUserRoles() {
  const { user } = useAuth();

  const { data: roles = [], isLoading } = useQuery({
    queryKey: ["user-roles", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user!.id);
      if (error) throw error;
      return data.map((r) => r.role as AppRole);
    },
  });

  const hasRole = (role: AppRole) => roles.includes(role);
  const isOwner = hasRole("owner");
  const isAdmin = isOwner || hasRole("admin");

  return { roles, isLoading, hasRole, isAdmin, isOwner };
}
