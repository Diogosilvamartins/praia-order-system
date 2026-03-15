import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useUserRoles } from "@/hooks/useUserRoles";

// Routes accessible by each role
const roleRoutes: Record<string, string[]> = {
  admin: ["*"], // admin can access everything
  caixa: ["/pdv"],
  garcom: ["/mesas", "/cardapio", "/pedidos", "/garcom"],
};

function getDefaultRoute(roles: string[]): string {
  if (roles.includes("admin")) return "/";
  if (roles.includes("garcom")) return "/mesas";
  if (roles.includes("caixa")) return "/pdv";
  return "/";
}

function canAccessRoute(roles: string[], path: string): boolean {
  if (roles.includes("admin")) return true;
  
  for (const role of roles) {
    const allowed = roleRoutes[role] || [];
    if (allowed.includes("*")) return true;
    if (allowed.some((r) => path === r || path.startsWith(r + "/"))) return true;
  }
  return false;
}

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { roles, isLoading: rolesLoading } = useUserRoles();
  const location = useLocation();

  if (loading || rolesLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Check route access based on roles
  if (roles.length > 0 && !canAccessRoute(roles, location.pathname)) {
    return <Navigate to={getDefaultRoute(roles)} replace />;
  }

  return <>{children}</>;
}
