import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { periodRange, type ProfitPeriod } from "@/lib/profitability";
import { rankWaiters, waiterReportTotals, type WaiterReportRow } from "@/lib/waiter-report";

const periods = [
  { id: "today", label: "Hoje" }, { id: "7d", label: "Últimos 7 dias" },
  { id: "month", label: "Este mês" }, { id: "custom", label: "Personalizado" },
] as const;
const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function WaiterReport() {
  const { tenantId } = useTenant();
  const [params, setParams] = useSearchParams();
  const period = (periods.find((p) => p.id === params.get("garcons_periodo"))?.id ?? "today") as ProfitPeriod;
  const today = new Date().toLocaleDateString("en-CA");
  const from = params.get("garcons_de") ?? today;
  const to = params.get("garcons_ate") ?? today;
  const setValues = (values: Record<string, string>) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    Object.entries(values).forEach(([key, value]) => next.set(key, value));
    return next;
  }, { replace: true });
  const range = periodRange(period, new Date(), from, to);
  const fromIso = range.from.toISOString(), toIso = range.to.toISOString();
  const { data: rows = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["waiter-report", tenantId, fromIso, toIso], enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_waiter_report", { _tenant_id: tenantId!, _from: fromIso, _to: toIso });
      if (error) throw error;
      return (data as unknown as WaiterReportRow[]).map((r) => ({ ...r,
        attendances: Number(r.attendances), quantity: Number(r.quantity), consumption_cents: Number(r.consumption_cents),
        expected_fee_cents: Number(r.expected_fee_cents), received_fee_cents: Number(r.received_fee_cents),
      }));
    },
  });
  const totals = waiterReportTotals(rows);
  const ranked = rankWaiters(rows);
  const best = ranked.find((r) => r.waiter_id && r.attendances > 0);

  return <section aria-label="Relatório de garçons" className="glass rounded-xl p-5 space-y-4">
    <div className="flex flex-wrap justify-between gap-3">
      <div><h2 className="text-xl font-display font-semibold">Atendimentos e repasse aos garçons</h2>
        <p className="text-sm text-muted-foreground">Cada pedido conta como um atendimento e mantém o garçom que o registrou, mesmo com troca na mesa. Pedidos do cliente ficam com o responsável pela mesa no momento do pedido.</p></div>
      <Button variant="outline" size="sm" onClick={() => refetch()}>Atualizar relatório</Button>
    </div>
    <div role="group" aria-label="Período do relatório de garçons" className="flex flex-wrap gap-2">
      {periods.map((p) => <Button key={p.id} size="sm" variant={period === p.id ? "default" : "outline"} aria-pressed={period === p.id} onClick={() => setValues({ garcons_periodo: p.id })}>{p.label}</Button>)}
    </div>
    {period === "custom" && <div className="flex flex-wrap gap-3">
      <div><Label htmlFor="waiter-from">Atendimentos de</Label><Input id="waiter-from" type="date" value={from} max={to} onChange={(e) => e.target.value && setValues({ garcons_de: e.target.value })} /></div>
      <div><Label htmlFor="waiter-to">Atendimentos até</Label><Input id="waiter-to" type="date" value={to} min={from} onChange={(e) => e.target.value && setValues({ garcons_ate: e.target.value })} /></div>
    </div>}
    <p className="text-xs text-muted-foreground">Atendimentos e consumo pela data do pedido; taxa recebida pela data da confirmação do pagamento. Cancelados e cobranças pendentes ou devolvidas não geram repasse. Encerrar a mesa, sozinho, não comprova recebimento da taxa.</p>
    {isLoading ? <p>Carregando relatório de garçons...</p> : isError ? <p role="alert" className="text-destructive">Não foi possível carregar o relatório. Tente atualizar.</p> : <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[{ label: "Atendimentos", value: totals.attendances }, { label: "Consumo atendido", value: money(totals.consumption_cents) }, { label: "Taxa recebida identificada", value: money(totals.received_fee_cents) }, { label: "Repasse por garçom", value: money(totals.attributed_fee_cents) }].map((card) => <div key={card.label} className="border border-border rounded-xl p-3 bg-card"><p className="text-xs text-muted-foreground">{card.label}</p><p className="text-xl font-bold">{card.value}</p></div>)}
      </div>
      {best && <p className="text-sm font-medium text-primary">Mais atendimentos: {best.name} · {best.attendances}</p>}
      {ranked.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum atendimento ou taxa recebida neste período.</p> : <div className="overflow-x-auto"><table className="w-full text-sm">
        <caption className="sr-only">Ranking de atendimentos e taxa de serviço por garçom</caption>
        <thead><tr className="border-b border-border">{["Garçom", "Atendimentos", "Qtd. produtos", "Consumo", "Taxa prevista", "Taxa recebida"].map((title) => <th key={title} className="p-3 text-left whitespace-nowrap">{title}</th>)}</tr></thead>
        <tbody>{ranked.map((r) => <tr key={r.waiter_id ?? "unassigned"} className="border-b border-border"><td className="p-3 whitespace-nowrap font-medium">{r.name}</td><td className="p-3">{r.attendances}</td><td className="p-3">{r.quantity}</td><td className="p-3 whitespace-nowrap">{money(r.consumption_cents)}</td><td className="p-3 whitespace-nowrap">{money(r.expected_fee_cents)}</td><td className="p-3 whitespace-nowrap font-semibold">{money(r.received_fee_cents)}</td></tr>)}</tbody>
      </table></div>}
      <p className="text-xs text-muted-foreground">A identificação começa nos novos pedidos. Registros antigos sem garçom não são atribuídos retroativamente. A taxa recebida inclui as novas cobranças de mesa do Mercado Pago e o excedente comprovado nas vendas presenciais do caixa, limitado à taxa prevista. Pagamentos antigos sem detalhamento não são estimados.</p>
    </>}
  </section>;
}