import { Link } from "react-router-dom";
import { Clock, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSubscription } from "@/hooks/use-subscription";
import { useUserRoles } from "@/hooks/useUserRoles";
import { trialDaysLeft } from "../../supabase/functions/subscription/rules";

/** Barra do topo do painel: dias que restam do teste grátis ou aviso de que ele terminou. Só dono e gerente veem. */
export function TrialBanner() {
  const { isAdmin } = useUserRoles();
  const { data } = useSubscription();
  if (!isAdmin || !data?.enabled) return null;

  const ended = data.status === "teste_encerrado";
  if (!ended && (data.status !== "teste" || !data.nextDueAt)) return null;
  const days = ended ? 0 : trialDaysLeft(new Date(data.nextDueAt!).getTime() / 1000, Date.now() / 1000);

  return (
    <div
      role="status"
      data-testid="trial-banner"
      className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2 text-sm ${
        ended ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-primary/30 bg-primary/5 text-foreground"
      }`}
    >
      <span className="flex items-center gap-2">
        {ended ? <Lock className="h-4 w-4 shrink-0" /> : <Clock className="h-4 w-4 shrink-0 text-primary" />}
        {ended
          ? "Seu teste grátis terminou. Novos pedidos estão bloqueados até você ativar um plano."
          : days === 1
            ? "Teste grátis: resta 1 dia com todos os recursos liberados."
            : `Teste grátis: restam ${days} dias com todos os recursos liberados.`}
      </span>
      <Button asChild size="sm" variant={ended ? "destructive" : "outline"}>
        <Link to="/assinatura">Escolher Plano</Link>
      </Button>
    </div>
  );
}
