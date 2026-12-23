import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, ArrowUp, Trophy } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import {
  isAboveTargetCmv, periodRange, rowCmv, rowMargin, rowProfit, sortRows, summarize,
  type ProductProfitRow, type ProfitPeriod, type ProfitSort,
} from "@/lib/profitability";

const PERIODS: { id: ProfitPeriod; label: string }[] = [
  { id: "today", label: "Hoje" },
  { id: "7d", label: "Últimos 7 dias" },
  { id: "month", label: "Este mês" },
  { id: "custom", label: "Período personalizado" },
];
const COLUMNS: { id: ProfitSort; label: string; numeric: boolean }[] = [
  { id: "name", label: "Produto", numeric: false },
  { id: "quantity", label: "Qtd. vendida", numeric: true },
  { id: "revenue", label: "Faturamento", numeric: true },
  { id: "cost", label: "Custo total", numeric: true },
  { id: "profit", label: "Lucro bruto", numeric: true },
  { id: "margin", label: "Margem", numeric: true },
];
const money = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const percent = (n: number | null) => (n == null ? "—" : `${n.toFixed(1).replace(".", ",")}%`);
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** "Lucratividade e CMV": lucro real por período e por produto. Só dono e gerente. */
export function ProfitabilityReport() {
  const { tenantId } = useTenant();
  const [params, setParams] = useSearchParams();
  const period = (PERIODS.find((p) => p.id === params.get("lucro"))?.id ?? "7d") as ProfitPeriod;
  const from = params.get("lucro_de") ?? todayIso();
  const to = params.get("lucro_ate") ?? todayIso();
  const sort = (COLUMNS.find((c) => c.id === params.get("lucro_ordem"))?.id ?? "profit") as ProfitSort;
  const descending = params.get("lucro_dir") !== "asc";
  const setParam = (values: Record<string, string>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(values).forEach(([key, value]) => next.set(key, value));
      return next;
    }, { replace: true });

  const range = periodRange(period, new Date(), from, to);
  const fromIso = range.from.toISOString();
  const toIso = range.to.toISOString();

  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ["profitability", tenantId, fromIso, toIso],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_profitability_report", { _tenant_id: tenantId!, _from: fromIso, _to: toIso });
      if (error) throw error;
      return ((data ?? []) as unknown as ProductProfitRow[]).map((r) => ({
        ...r, quantity: Number(r.quantity), revenue: Number(r.revenue), cost: Number(r.cost),
        target_cmv_percent: r.target_cmv_percent == null ? null : Number(r.target_cmv_percent),
      }));
    },
  });

  const totals = summarize(rows);
  const sorted = sortRows(rows, sort, descending);
  // O destaque só vale para produtos com ficha técnica: sem custo, o lucro não é real
  const best = sortRows(rows.filter((r) => r.has_cost), "profit", true)[0] ?? null;
  const withoutCost = rows.filter((r) => !r.has_cost).length;

  return (
    <section aria-label="Lucratividade e CMV" className="glass rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-semibold text-foreground">Lucratividade e CMV</h2>
          <p className="text-sm text-muted-foreground">Lucro real das vendas, com o custo da ficha técnica de cada produto. Pedidos cancelados não entram.</p>
        </div>
        <div role="group" aria-label="Período" className="flex flex-wrap gap-2">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={period === p.id}
              onClick={() => setParam({ lucro: p.id })}
              className={cn("rounded-full px-3 py-1.5 text-sm font-medium transition", period === p.id ? "bg-primary text-primary-foreground" : "border border-border bg-card text-muted-foreground hover:bg-secondary")}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {period === "custom" && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="profit-from">De</Label>
            <Input id="profit-from" type="date" value={from} max={to} onChange={(e) => e.target.value && setParam({ lucro_de: e.target.value })} className="w-44" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="profit-to">Até</Label>
            <Input id="profit-to" type="date" value={to} min={from} onChange={(e) => e.target.value && setParam({ lucro_ate: e.target.value })} className="w-44" />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Faturamento Bruto</p>
          <p className="text-2xl font-bold text-foreground">{money(totals.revenue)}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Custo Total de Insumos (CMV Real)</p>
          <p className="text-2xl font-bold text-foreground">{money(totals.cost)}</p>
          <p className="text-sm text-muted-foreground">CMV de {percent(totals.cmvPercent)}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Lucro Bruto Real</p>
          <p className={cn("text-2xl font-bold", totals.profit < 0 ? "text-destructive" : "text-emerald-600")}>{money(totals.profit)}</p>
          <p className="text-sm text-muted-foreground">Margem de {percent(totals.marginPercent)}</p>
        </div>
      </div>

      {withoutCost > 0 && (
        <p className="text-sm text-muted-foreground">
          {withoutCost === 1 ? "1 produto vendido não tem ficha técnica" : `${withoutCost} produtos vendidos não têm ficha técnica`}: entram com custo zero, e o lucro aparece maior do que o real.
        </p>
      )}

      {isError ? (
        <p className="text-sm text-destructive">Não foi possível carregar o relatório.</p>
      ) : isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando...</p>
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Nenhuma venda no período.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                {COLUMNS.map((column) => (
                  <th key={column.id} aria-sort={sort === column.id ? (descending ? "descending" : "ascending") : "none"} className={cn("px-4 py-3 font-medium text-muted-foreground", column.numeric ? "text-right" : "text-left")}>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 hover:text-foreground"
                      onClick={() => setParam({ lucro_ordem: column.id, lucro_dir: sort === column.id && descending ? "asc" : "desc" })}
                    >
                      {column.label}
                      {sort === column.id && (descending ? <ArrowDown className="h-3.5 w-3.5" /> : <ArrowUp className="h-3.5 w-3.5" />)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const profit = rowProfit(r);
                const above = isAboveTargetCmv(r);
                return (
                  <tr key={r.product_id} className="border-b border-border/50 last:border-0">
                    <td className="px-4 py-3">
                      <span className="font-medium text-foreground">{r.name}</span>
                      <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
                        {best?.product_id === r.product_id && profit > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-700"><Trophy className="h-3 w-3" /> Mais lucro</span>
                        )}
                        {above && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
                            <AlertTriangle className="h-3 w-3" /> CMV {percent(rowCmv(r))} (meta {percent(r.target_cmv_percent)})
                          </span>
                        )}
                        {!r.has_cost && <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground">sem ficha técnica</span>}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-foreground">{r.quantity.toLocaleString("pt-BR")}</td>
                    <td className="px-4 py-3 text-right text-foreground">{money(r.revenue)}</td>
                    <td className="px-4 py-3 text-right text-foreground">{r.has_cost ? money(r.cost) : "—"}</td>
                    <td className={cn("px-4 py-3 text-right font-semibold", profit < 0 ? "text-destructive" : "text-emerald-600")}>{money(profit)}</td>
                    <td className="px-4 py-3 text-right text-foreground">{r.has_cost ? percent(rowMargin(r)) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
