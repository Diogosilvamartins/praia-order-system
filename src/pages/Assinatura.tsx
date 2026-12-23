import { useTenant } from "@/hooks/useTenant";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { CreditCard, CheckCircle2, AlertTriangle, Lock, QrCode, Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePlan, type Plan } from "@/hooks/use-plan";
import { cyclePriceCents, monthlyEquivalentCents, type BillingCycle, type PlanId } from "../../supabase/functions/subscription/rules";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useSubscription } from "@/hooks/use-subscription";
import { startPix, pixReturnParams } from "@/lib/pix";
import { invokeMp, type PixCharge } from "@/lib/mercadopago";
import { closePayTab, goToPay, openPayTab } from "@/lib/pay-tab";
import { MercadoPagoPixDialog } from "@/components/MercadoPagoPixDialog";

const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (d: string | number) => new Date(typeof d === "number" ? d * 1000 : d).toLocaleDateString("pt-BR");

// O que cada plano mostra na comparação
const BASE_FEATURES = [
  "Cardápio digital com QR Code",
  "Pedidos na mesa / guarda-sol",
  "Chamado de garçom",
  "Painel de cozinha e pedidos",
  "Configurações da loja",
];
const planFeatures = (p: Plan) => [
  ...BASE_FEATURES.map((label) => ({ label, on: true })),
  { label: p.has_ai ? `IA no Cardápio (${p.ai_monthly_limit} usos por mês)` : "IA no Cardápio", on: p.has_ai },
  { label: "Divulgação no Instagram (Meta Muse e publicação direta)", on: p.has_instagram },
  { label: "Eventos e promoções no cardápio", on: p.has_instagram },
  { label: "Certificado Digital A1 (NF-e / NFC-e)", on: p.has_fiscal },
  { label: "Ficha Técnica e cálculo de CMV", on: p.has_stock },
  { label: "Estoque automático", on: p.has_stock },
  { label: "Entrada de compras por XML ou foto do cupom", on: p.has_stock },
  { label: "Relatório de Lucratividade", on: p.has_stock },
];

const statusInfo = {
  sem_assinatura: { label: "Sem assinatura", icon: CreditCard, tone: "text-muted-foreground" },
  teste: { label: "Período grátis", icon: CheckCircle2, tone: "text-primary" },
  teste_encerrado: { label: "Período grátis encerrado", icon: Lock, tone: "text-destructive" },
  em_dia: { label: "Em dia", icon: CheckCircle2, tone: "text-primary" },
  atrasada: { label: "Mensalidade atrasada", icon: AlertTriangle, tone: "text-destructive" },
  bloqueada: { label: "Sistema bloqueado", icon: Lock, tone: "text-destructive" },
};

export default function Assinatura() {
  const { data, isLoading, isError, refetch } = useSubscription();
  const { tenantId, activeTenant, refetch: refetchTenants } = useTenant();
  const { plans, plan: currentPlan, isTrial } = usePlan();
  const [params] = useSearchParams();
  const payTab = useRef<Window | null>(null);
  const [cycle, setCycle] = useState<BillingCycle>("monthly");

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
        if (data?.paid) toast.success("Pix recebido! Sua assinatura foi renovada.");
        else toast.warning("Ainda não recebemos a confirmação do Pix. A situação é atualizada assim que o pagamento for confirmado.");
        refetch();
        refetchTenants(); // o plano pago passa a valer na hora
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pixNsu]);

  // Mercado Pago (conta da plataforma): Pix com QR Code na tela ou cartão na página do Mercado Pago
  const [mpCharge, setMpCharge] = useState<PixCharge | null>(null);
  const mpPay = useMutation({
    mutationFn: async ({ plan, method }: { plan: PlanId; method: "pix" | "card" }) => {
      // A aba do cartão precisa abrir no próprio clique
      const tab = method === "card" ? openPayTab(true) : null;
      try {
        const created = await invokeMp<PixCharge & { url?: string }>("subscription", { action: "mp_checkout", tenant_id: tenantId, plan, cycle, method });
        if (method === "card") {
          if (!created.url) throw new Error("O Mercado Pago não devolveu a página de pagamento");
          goToPay(tab, created.url);
        } else setMpCharge(created);
      } catch (e) {
        closePayTab(tab);
        throw e;
      }
    },
    onError: (e: Error) => toast.error(e.message, { duration: 15000 }),
  });
  const checkMp = useCallback(async (id: string) => {
    const status = await invokeMp<{ paid?: boolean }>("subscription", { action: "mp_status", payment_id: id });
    return !!status.paid;
  }, []);
  const mpPaid = useCallback(() => {
    setMpCharge(null);
    toast.success("Pagamento recebido! Sua assinatura foi renovada.");
    refetch();
    refetchTenants(); // o plano pago passa a valer na hora
  }, [refetch, refetchTenants]);

  // Volta do cartão pelo Mercado Pago
  const mpRef = params.get("mp_ref");
  useEffect(() => {
    if (!mpRef) return;
    checkMp(mpRef).then((paid) => {
      if (paid) mpPaid();
      else toast.warning("Ainda não recebemos a confirmação do pagamento. A situação é atualizada assim que ele for confirmado.");
    }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mpRef]);

  const pix = useMutation({ mutationFn: (plan: PlanId) => startPix("subscription", { action: "pix_checkout", tenant_id: tenantId, plan, cycle }) });

  const subscribe = useMutation({
    mutationFn: async (plan: PlanId) => {
      const { data, error } = await supabase.functions.invoke("subscription", { body: { action: "checkout", tenant_id: tenantId, plan, cycle } });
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

  const startCheckout = (plan: PlanId) => {
    const embedded = window.self !== window.top;
    // A aba precisa ser aberta no próprio clique, senão o navegador bloqueia.
    payTab.current = embedded ? window.open("", "_blank") : null;
    subscribe.mutate(plan);
  };

  const info = statusInfo[data?.status ?? "sem_assinatura"];
  const Icon = info.icon;

  return (
    <AppLayout>
      <div className="max-w-5xl space-y-6">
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
              <p className="text-foreground">
                {data.status === "teste_encerrado" ? "Seu período de teste grátis terminou. Novos pedidos estão bloqueados até você escolher e ativar um dos planos abaixo." : isTrial ? "Você está no período de teste grátis, com todos os recursos do plano Beach Club (Completo) liberados." : <>Plano atual: <strong>{currentPlan?.name ?? "—"}</strong> — {brl(data.priceCents ?? 0)} / {data.billingCycle === "annual" ? "ano" : "mês"}</>}
              </p>
              {data.nextDueAt && <p className="text-sm text-muted-foreground">{data.status === "teste" ? "Grátis até" : data.hasCardSubscription ? "Próxima cobrança" : "Pago até"}: {date(data.nextDueAt)}</p>}
              {data.status === "atrasada" && (
                <p className="text-sm text-destructive">
                  Atenção: com duas mensalidades atrasadas o sistema é bloqueado para toda a equipe e para os clientes.
                </p>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-display font-bold text-foreground">Planos</h2>
                <div className="flex flex-wrap items-center gap-3">
                  <div role="radiogroup" aria-label="Ciclo de cobrança" className="inline-flex rounded-full border border-border bg-card p-1">
                    {([["monthly", "Mensal"], ["annual", "Anual"]] as const).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={cycle === value}
                        onClick={() => setCycle(value)}
                        className={cn("px-4 py-1.5 rounded-full text-sm font-medium transition", cycle === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">
                    Economize 2 meses no plano anual
                  </span>
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                {plans.map((p) => {
                  const isCurrent = !isTrial && currentPlan?.id === p.id;
                  const isUpgrade = !isTrial && !!currentPlan && p.price_cents > currentPlan.price_cents;
                  return (
                    <div
                      key={p.id}
                      data-testid={`plan-${p.id}`}
                      className={cn("rounded-2xl border bg-card p-5 flex flex-col gap-4", isCurrent ? "border-primary ring-2 ring-primary/30" : p.id === "profissional" ? "border-accent ring-1 ring-accent/40" : "border-border")}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-lg font-display font-bold text-foreground">{p.name}</h3>
                          {isCurrent ? (
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary text-primary-foreground whitespace-nowrap">Plano atual</span>
                          ) : p.id === "profissional" ? (
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-accent text-accent-foreground whitespace-nowrap">Mais Escolhido</span>
                          ) : null}
                        </div>
                        <p className="text-sm text-muted-foreground">{p.description}</p>
                      </div>
                      <p className="text-3xl font-bold text-foreground">
                        {brl(monthlyEquivalentCents(p.price_cents, cycle))} <span className="text-base font-normal text-muted-foreground">/ mês</span>
                        {cycle === "annual" && (
                          <span className="block text-sm font-normal text-muted-foreground">cobrado {brl(cyclePriceCents(p.price_cents, cycle))}/ano</span>
                        )}
                      </p>
                      <ul className="space-y-1.5 text-sm flex-1">
                        {planFeatures(p).map((f) => (
                          <li key={f.label} className={cn("flex items-start gap-2", f.on ? "text-foreground" : "text-muted-foreground line-through")}>
                            {f.on ? <Check className="h-4 w-4 mt-0.5 shrink-0 text-primary" /> : <X className="h-4 w-4 mt-0.5 shrink-0" />}
                            <span>{f.label}</span>
                          </li>
                        ))}
                      </ul>
                      {!data.hasCardSubscription && (
                        <div className="space-y-2">
                          <Button className="w-full" variant={isCurrent || isUpgrade || isTrial ? "default" : "outline"} onClick={() => pix.mutate(p.id)} disabled={pix.isPending}>
                            <QrCode className="h-4 w-4 mr-2" />
                            {pix.isPending && pix.variables === p.id ? "Abrindo..." : isCurrent ? (cycle === "annual" ? "Pagar anuidade com Pix" : "Pagar mensalidade com Pix") : isUpgrade ? "Fazer upgrade com Pix" : isTrial ? "Assinar com Pix" : "Mudar para este plano"}
                          </Button>
                          {data.mercadoPago && (
                            <>
                              <Button className="w-full" variant="outline" onClick={() => mpPay.mutate({ plan: p.id, method: "pix" })} disabled={mpPay.isPending}>
                                <QrCode className="h-4 w-4 mr-2" />
                                {mpPay.isPending && mpPay.variables?.plan === p.id && mpPay.variables.method === "pix" ? "Gerando..." : "Pix pelo Mercado Pago"}
                              </Button>
                              <Button className="w-full" variant="outline" onClick={() => mpPay.mutate({ plan: p.id, method: "card" })} disabled={mpPay.isPending}>
                                <CreditCard className="h-4 w-4 mr-2" />
                                {mpPay.isPending && mpPay.variables?.plan === p.id && mpPay.variables.method === "card" ? "Abrindo..." : "Cartão pelo Mercado Pago"}
                              </Button>
                            </>
                          )}
                          {data.status === "sem_assinatura" && (
                            <Button className="w-full" variant="ghost" onClick={() => startCheckout(p.id)} disabled={subscribe.isPending}>
                              <CreditCard className="h-4 w-4 mr-2" />
                              {subscribe.isPending && subscribe.variables === p.id ? "Abrindo..." : "Assinar com cartão"}
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">
                {data.hasCardSubscription
                  ? "Sua mensalidade é cobrada no cartão. Para trocar de plano, fale com o suporte."
                  : "No Pix e no cartão pelo Mercado Pago, cada pagamento vale 30 dias no mensal ou 365 dias no anual, e o plano escolhido passa a valer assim que o pagamento é confirmado."}
              </p>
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
      <MercadoPagoPixDialog charge={mpCharge} check={checkMp} onPaid={mpPaid} onClose={() => setMpCharge(null)} />
    </AppLayout>
  );
}
