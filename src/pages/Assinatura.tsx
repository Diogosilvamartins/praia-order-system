import { useTenant } from "@/hooks/useTenant";
import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { CreditCard, CheckCircle2, AlertTriangle, Lock, QrCode } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useSubscription } from "@/hooks/use-subscription";
import { startPix, pixReturnParams } from "@/lib/pix";

const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (d: string | number) => new Date(typeof d === "number" ? d * 1000 : d).toLocaleDateString("pt-BR");

const statusInfo = {
  sem_assinatura: { label: "Sem assinatura", icon: CreditCard, tone: "text-muted-foreground" },
  teste: { label: "Período grátis", icon: CheckCircle2, tone: "text-primary" },
  em_dia: { label: "Em dia", icon: CheckCircle2, tone: "text-primary" },
  atrasada: { label: "Mensalidade atrasada", icon: AlertTriangle, tone: "text-destructive" },
  bloqueada: { label: "Sistema bloqueado", icon: Lock, tone: "text-destructive" },
};

export default function Assinatura() {
  const { data, isLoading, isError, refetch } = useSubscription();
  const { tenantId, activeTenant } = useTenant();
  const [params] = useSearchParams();
  const payTab = useRef<Window | null>(null);

  useEffect(() => {
    if (params.get("ok")) {
      toast.success("Assinatura recebida! A situação é atualizada assim que o pagamento for confirmado.");
      refetch();
    }
  }, [params, refetch]);

  // Volta do Pix (InfinitePay): confirma o pagamento e atualiza a situação.
  const pixReturn = pixReturnParams(params);
  const pixNsu = pixReturn?.order_nsu;
  useEffect(() => {
    if (!pixNsu) return;
    supabase.functions.invoke("subscription", { body: { action: "pix_confirm", ...pixReturnParams(params) } })
      .then(({ data }) => {
        if (data?.paid) toast.success("Pix recebido! Mensalidade paga por mais um mês.");
        else toast.warning("Ainda não recebemos a confirmação do Pix. A situação é atualizada assim que o pagamento for confirmado.");
        refetch();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pixNsu]);

  const pix = useMutation({ mutationFn: () => startPix("subscription", { action: "pix_checkout", tenant_id: tenantId }) });

  const subscribe = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("subscription", { body: { action: "checkout", tenant_id: tenantId } });
      if (error || !data?.url) {
        // Em erro, o motivo vem no corpo da resposta da função.
        const body = error ? await (error as { context?: Response }).context?.json?.().catch(() => null) : data;
        throw new Error(typeof body?.error === "string" ? body.error : "Não foi possível abrir o pagamento");
      }
      return data as { url: string; pixError?: string };
    },
    onSuccess: ({ url, pixError }) => {
      if (pixError) toast.warning(
        pixError.includes("activated in your dashboard")
          ? "O Pix ainda não está liberado na sua conta Stripe para mensalidade; abrindo só com cartão."
          : "O Stripe não liberou o Pix para a mensalidade; abrindo só com cartão. Motivo: " + pixError,
        { duration: 20000 },
      );
      // O Stripe não abre dentro de uma janela embutida (como a pré-visualização): usa a aba aberta no clique.
      if (payTab.current && !payTab.current.closed) payTab.current.location.href = url;
      else window.location.assign(url);
      payTab.current = null;
    },
    onError: (e: Error) => {
      payTab.current?.close();
      payTab.current = null;
      toast.error(e.message, { duration: 15000 });
    },
  });

  const startCheckout = () => {
    const embedded = window.self !== window.top;
    // A aba precisa ser aberta no próprio clique, senão o navegador bloqueia.
    payTab.current = embedded ? window.open("", "_blank") : null;
    subscribe.mutate();
  };

  const info = statusInfo[data?.status ?? "sem_assinatura"];
  const Icon = info.icon;

  return (
    <AppLayout>
      <div className="max-w-2xl space-y-6">
        <h1 className="text-2xl font-display font-bold text-foreground">Assinatura{activeTenant ? ` — ${activeTenant.name}` : ""}</h1>

        {isLoading ? (
          <p className="text-muted-foreground">Carregando...</p>
        ) : isError ? (
          <p className="text-destructive">Não foi possível consultar a assinatura.</p>
        ) : !data?.enabled ? (
          <p className="text-muted-foreground">A cobrança da mensalidade ainda não foi configurada neste sistema.</p>
        ) : (
          <>
            <div className="rounded-2xl border border-border bg-card p-6 space-y-3">
              <div className={`flex items-center gap-2 font-semibold ${info.tone}`}>
                <Icon className="h-5 w-5" /> {info.label}
              </div>
              <p className="text-3xl font-bold text-foreground">
                {brl(data.priceCents ?? 19990)} <span className="text-base font-normal text-muted-foreground">/ mês</span>
              </p>
              {data.nextDueAt && <p className="text-sm text-muted-foreground">{data.status === "teste" ? "Grátis até" : data.hasCardSubscription ? "Próxima cobrança" : "Pago até"}: {date(data.nextDueAt)}</p>}
              {data.status === "atrasada" && (
                <p className="text-sm text-destructive">
                  Atenção: com duas mensalidades atrasadas o sistema é bloqueado para toda a equipe e para os clientes.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {data.status === "sem_assinatura" && (
                  <Button onClick={startCheckout} disabled={subscribe.isPending}>
                    <CreditCard className="h-4 w-4 mr-2" />
                    {subscribe.isPending ? "Abrindo..." : "Assinar com cartão"}
                  </Button>
                )}
                {!data.hasCardSubscription && (
                  <Button variant="outline" onClick={() => pix.mutate()} disabled={pix.isPending}>
                    <QrCode className="h-4 w-4 mr-2" />
                    {pix.isPending ? "Abrindo..." : "Pagar mensalidade com Pix"}
                  </Button>
                )}
              </div>
              {!data.hasCardSubscription && (
                <p className="text-xs text-muted-foreground">
                  No Pix, cada pagamento vale um mês: é preciso pagar de novo a cada mensalidade.
                </p>
              )}
            </div>

            {!!data.overdueInvoices?.length && (
              <div className="rounded-2xl border border-destructive/40 bg-card p-6 space-y-3">
                <h2 className="font-semibold text-foreground">Mensalidades em atraso</h2>
                {data.overdueInvoices.map((inv, i) => (
                  <div key={i} className="flex items-center justify-between gap-3">
                    <span className="text-sm text-foreground">
                      {brl(inv.amount)}{inv.due ? ` — venceu em ${date(inv.due)}` : ""}
                    </span>
                    {inv.url && (
                      <Button asChild size="sm"><a href={inv.url} target="_blank" rel="noreferrer">Pagar</a></Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}
