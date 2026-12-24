import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useUserRoles } from "@/hooks/useUserRoles";
import { useTenant } from "@/hooks/useTenant";
import { canAccessRoute, getDefaultRoute } from "@/lib/access";
import { Button } from "@/components/ui/button";

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, signOut } = useAuth();
  const { roles, isOwner, isLoading: rolesLoading } = useUserRoles();
  const { tenants } = useTenant();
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

  // A new account with no establishment registers one first
  if (!isOwner && tenants.length === 0) {
    return <Navigate to="/onboarding" replace />;
  }

  // An account with no profile opens nothing until an administrator assigns one
  if (roles.length === 0) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="max-w-sm text-center space-y-4">
          <h1 className="text-xl font-display font-bold text-foreground">Conta sem perfil</h1>
          <p className="text-sm text-muted-foreground">
            Sua conta ainda não tem um perfil de acesso. Peça ao administrador para liberar seu perfil (administrador, garçom, caixa, cozinha ou bar).
          </p>
          <Button variant="outline" onClick={() => signOut()}>Sair</Button>
        </div>
      </div>
    );
  }

  if (!canAccessRoute(roles, location.pathname)) {
    return <Navigate to={getDefaultRoute(roles)} replace />;
  }

  return <>{children}</>;
}
