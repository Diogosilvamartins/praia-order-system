import { describe, expect, it } from "vitest";
import { isLowStock } from "@/lib/stock";
import { isAboveTargetCmv, periodRange, sortRows, summarize, type ProductProfitRow } from "@/lib/profitability";

const row = (over: Partial<ProductProfitRow>): ProductProfitRow => ({
  product_id: "p", name: "Produto", quantity: 1, revenue: 0, cost: 0, target_cmv_percent: 30, has_cost: true, ...over,
});

describe("alerta de estoque mínimo", () => {
  it("alerta quando atinge ou fica abaixo do mínimo", () => {
    expect(isLowStock({ stock_quantity: 5, min_stock: 5 })).toBe(true);
    expect(isLowStock({ stock_quantity: 2, min_stock: 5 })).toBe(true);
    expect(isLowStock({ stock_quantity: -1, min_stock: 0 })).toBe(true);
    expect(isLowStock({ stock_quantity: 6, min_stock: 5 })).toBe(false);
  });

  it("não alerta insumo sem controle de estoque", () => {
    expect(isLowStock({ stock_quantity: 0, min_stock: 0 })).toBe(false);
  });
});

describe("lucratividade e CMV", () => {
  it("soma faturamento, custo, lucro, CMV e margem", () => {
    const totals = summarize([row({ revenue: 100, cost: 30 }), row({ revenue: 100, cost: 50 })]);
    expect(totals).toEqual({ revenue: 200, cost: 80, profit: 120, cmvPercent: 40, marginPercent: 60 });
    expect(summarize([]).cmvPercent).toBeNull();
  });

  it("alerta produto com CMV acima da meta", () => {
    expect(isAboveTargetCmv(row({ revenue: 100, cost: 31, target_cmv_percent: 30 }))).toBe(true);
    expect(isAboveTargetCmv(row({ revenue: 100, cost: 30, target_cmv_percent: 30 }))).toBe(false);
    expect(isAboveTargetCmv(row({ revenue: 100, cost: 0, has_cost: false }))).toBe(false);
  });

  it("ordena pelo lucro, do maior para o menor", () => {
    const rows = [row({ name: "A", revenue: 50, cost: 40 }), row({ name: "B", revenue: 80, cost: 20 })];
    expect(sortRows(rows, "profit", true).map((r) => r.name)).toEqual(["B", "A"]);
  });

  it("calcula os períodos", () => {
    const now = new Date(2026, 11, 23, 15, 0, 0);
    expect(periodRange("today", now).from).toEqual(new Date(2026, 11, 23));
    expect(periodRange("7d", now).from).toEqual(new Date(2026, 11, 17));
    expect(periodRange("month", now).from).toEqual(new Date(2026, 11, 1));
    const custom = periodRange("custom", now, "2026-12-01", "2026-12-10");
    expect(custom.from).toEqual(new Date(2026, 11, 1));
    expect(custom.to).toEqual(new Date(2026, 11, 10, 23, 59, 59, 999));
    // Período personalizado invertido vale hoje
    expect(periodRange("custom", now, "2026-12-10", "2026-12-01").from).toEqual(new Date(2026, 11, 23));
  });
});
