import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Banknote } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { usePaymentMethods } from "@/hooks/use-payment-methods";
import { MercadoPagoCard } from "@/components/MercadoPagoCard";

// Pix e cartão são só pelo Mercado Pago. As contas InfinitePay e Stripe já cadastradas continuam guardadas, sem tela.
export default function PagamentosConfig() {
  const { tenantId, tenantRole, activeTenant } = useTenant();
  const methods = usePaymentMethods();
  const queryClient = useQueryClient();
  const isTenantOwner = tenantRole === "owner";
  const [saving, setSaving] = useState<"cash" | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["payment-methods", tenantId] });

  const saveCash = async (on: boolean) => {
    if (!tenantId) return;
    setSaving("cash");
    try {
      const { error } = await supabase.rpc("set_tenant_payment_methods", { _tenant_id: tenantId, _cash: on });
      if (error) throw error;
      await refresh();
      toast.success(on ? "Pagamento presencial ativado!" : "Pagamento presencial desativado!");
    } catch (error) {
      toast.error((error as { message?: string })?.message || "Não foi possível salvar");
    } finally {
      setSaving(null);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-2xl">
        <div>
          <Link to="/configuracoes" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Configurações
          </Link>
          <h1 className="text-2xl font-bold text-foreground mt-2">Meios de Pagamento</h1>
          <p className="text-sm text-muted-foreground">
            Contas que recebem as vendas de {activeTenant?.name ?? "este estabelecimento"}. Pix e cartão são recebidos pelo Mercado Pago, na conta do próprio estabelecimento.
          </p>
        </div>

        {!isTenantOwner ? (
          <div className="glass rounded-xl p-6 text-sm text-muted-foreground">
            Só o dono do estabelecimento pode ver e alterar os meios de pagamento.
          </div>
        ) : (
          <>
            {tenantId && <MercadoPagoCard tenantId={tenantId} />}

            {/* Presencial */}
            <section className="glass rounded-xl p-6">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-primary/10"><Banknote className="h-5 w-5 text-primary" /></div>
                <div className="flex-1">
                  <h2 className="font-semibold text-foreground">Pagamento Presencial (Dinheiro / Maquininha)</h2>
                  <p className="text-sm text-muted-foreground">O cliente paga direto no caixa ou com o garçom</p>
                </div>
                <Switch
                  aria-label="Aceitar pagamento presencial"
                  checked={methods.cash}
                  disabled={saving !== null || methods.isLoading}
                  onCheckedChange={saveCash}
                />
              </div>
            </section>
          </>
        )}
      </div>
    </AppLayout>
  );
}
