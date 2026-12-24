import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import { useTenant } from "./useTenant";
import { getEffectiveRoles } from "@/lib/access";

// owner = desenvolvedor; admin = dono/gerente do estabelecimento
export type AppRole = "owner" | "admin" | "caixa" | "garcom" | "cozinha" | "bar";

export function useUserRoles() {
  const { user } = useAuth();
  const { tenantRole, isLoading: tenantLoading } = useTenant();

  const { data: appRoles = [], isLoading: rolesLoading } = useQuery({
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

  // O perfil de administrador só vale no estabelecimento onde a pessoa é dona ou gerente.
  const roles = getEffectiveRoles(appRoles, tenantRole) as AppRole[];
  const hasRole = (role: AppRole) => roles.includes(role);
  const isOwner = hasRole("owner");
  const isAdmin = isOwner || hasRole("admin");

  return { roles, isLoading: rolesLoading || tenantLoading, hasRole, isAdmin, isOwner };
}
