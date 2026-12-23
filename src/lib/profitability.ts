// Relatório "Lucratividade e CMV": período e totais.

export type ProfitPeriod = "today" | "7d" | "month" | "custom";

export type ProductProfitRow = {
  product_id: string;
  name: string;
  quantity: number;
  revenue: number;
  cost: number;
  target_cmv_percent: number | null;
  /** Falso quando o produto não tem ficha técnica: o custo zero não é real. */
  has_cost: boolean;
};

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
const parseDay = (value?: string | null) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};

/** Início e fim do período, no horário do aparelho. Período personalizado inválido vale hoje. */
export function periodRange(period: ProfitPeriod, now: Date, from?: string | null, to?: string | null): { from: Date; to: Date } {
  if (period === "7d") {
    const start = startOfDay(now);
    start.setDate(start.getDate() - 6);
    return { from: start, to: endOfDay(now) };
  }
  if (period === "month") return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: endOfDay(now) };
  if (period === "custom") {
    const a = parseDay(from);
    const b = parseDay(to);
    if (a && b && a <= b) return { from: a, to: endOfDay(b) };
  }
  return { from: startOfDay(now), to: endOfDay(now) };
}

export const rowProfit = (row: ProductProfitRow) => row.revenue - row.cost;
export const rowMargin = (row: ProductProfitRow) => (row.revenue > 0 ? (rowProfit(row) / row.revenue) * 100 : null);
export const rowCmv = (row: ProductProfitRow) => (row.revenue > 0 ? (row.cost / row.revenue) * 100 : null);

/** CMV real do produto acima da meta definida na ficha técnica. */
export function isAboveTargetCmv(row: ProductProfitRow): boolean {
  const cmv = rowCmv(row);
  return row.has_cost && row.target_cmv_percent != null && cmv != null && cmv > row.target_cmv_percent;
}

export function summarize(rows: ProductProfitRow[]) {
  const revenue = rows.reduce((sum, r) => sum + r.revenue, 0);
  const cost = rows.reduce((sum, r) => sum + r.cost, 0);
  const profit = revenue - cost;
  return {
    revenue,
    cost,
    profit,
    cmvPercent: revenue > 0 ? (cost / revenue) * 100 : null,
    marginPercent: revenue > 0 ? (profit / revenue) * 100 : null,
  };
}

export type ProfitSort = "profit" | "quantity" | "revenue" | "cost" | "margin" | "name";

export function sortRows(rows: ProductProfitRow[], sort: ProfitSort, descending: boolean): ProductProfitRow[] {
  const value = (r: ProductProfitRow): number | string =>
    sort === "name" ? r.name.toLowerCase() : sort === "profit" ? rowProfit(r) : sort === "margin" ? rowMargin(r) ?? -Infinity : r[sort];
  const sorted = [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    return typeof x === "string" ? x.localeCompare(y as string) : x - (y as number);
  });
  return descending ? sorted.reverse() : sorted;
}
