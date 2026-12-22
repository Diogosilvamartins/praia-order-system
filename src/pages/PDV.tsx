import { motion } from "framer-motion";
import { AppLayout } from "@/components/AppLayout";
import { useUserRoles } from "@/hooks/useUserRoles";
import { Shield, Monitor } from "lucide-react";
import { CashSessionControl } from "@/components/pdv/CashSessionControl";
import { PDVSaleScreen } from "@/components/pdv/PDVSaleScreen";
import { TableReceivables } from "@/components/pdv/TableReceivables";
import { useCashSession } from "@/hooks/use-cash-session";

export default function PDV() {
  const { isAdmin, hasRole, isLoading: rolesLoading } = useUserRoles();
  const { activeSession, sessionLoading } = useCashSession();

  const canAccess = isAdmin || hasRole("caixa");

  if (rolesLoading || sessionLoading) {
    return (
      <AppLayout>
        <p className="text-muted-foreground">Carregando...</p>
      </AppLayout>
    );
  }

  if (!canAccess) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center py-20">
          <Shield className="h-12 w-12 text-muted-foreground mb-4" />
          <h2 className="text-xl font-semibold text-foreground">Acesso Restrito</h2>
          <p className="text-muted-foreground mt-1">
            Apenas administradores e operadores de caixa podem acessar o PDV.
          </p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-4"
      >
        <div className="flex items-center gap-3">
          <Monitor className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-2xl font-display font-bold text-foreground">PDV</h1>
            <p className="text-sm text-muted-foreground">Ponto de Venda</p>
          </div>
        </div>

        <TableReceivables />
        <CashSessionControl />
        {activeSession && <PDVSaleScreen />}
      </motion.div>
    </AppLayout>
  );
}
