import { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useUserRoles } from "@/hooks/useUserRoles";
import { useSubscription } from "@/hooks/use-subscription";

const OPEN_PATHS = ["/login", "/assinatura", "/onboarding"];

export function SubscriptionGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { isAdmin, isOwner } = useUserRoles();
  const { data } = useSubscription();

  // O desenvolvedor entra mesmo em estabelecimento bloqueado, para dar suporte
  if (!data?.blocked || isOwner || OPEN_PATHS.includes(pathname)) return <>{children}</>;

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="max-w-md w-full text-center space-y-4 rounded-2xl border border-border bg-card p-8">
        <Lock className="h-12 w-12 mx-auto text-destructive" />
        <h1 className="text-2xl font-display font-bold text-foreground">Sistema bloqueado</h1>
        <p className="text-muted-foreground">
          {isAdmin
            ? "A mensalidade deste estabelecimento não está em dia. Regularize o pagamento para liberar o sistema."
            : "O sistema está temporariamente indisponível. Fale com o responsável pelo estabelecimento."}
        </p>
        {isAdmin ? (
          <Button asChild><Link to="/assinatura">Regularizar mensalidade</Link></Button>
        ) : !user ? (
          <Button asChild variant="outline"><Link to="/login">Sou o administrador</Link></Button>
        ) : null}
      </div>
    </div>
  );
}
