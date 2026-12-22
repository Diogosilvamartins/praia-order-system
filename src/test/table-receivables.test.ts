import { describe, expect, it } from "vitest";
import { getTableReceivables } from "@/lib/table-receivables";

const tables = [
  { id: "table-1", name: "Mesa 1", current_order_id: null },
  { id: "table-2", name: "Mesa 2", current_order_id: null },
];

describe("valores a receber por mesa", () => {
  it("soma todos os pedidos em aberto da mesma mesa", () => {
    const result = getTableReceivables(tables, [
      { id: "order-1", table_name: "Mesa 1", status: "novo", total: 25 },
      { id: "order-2", table_name: "1", status: "pronto", total: 15.5 },
    ]);

    expect(result[0].total).toBe(40.5);
    expect(result[0].orderCount).toBe(2);
  });

  it("não inclui pedidos entregues ou cancelados", () => {
    const result = getTableReceivables(tables, [
      { id: "order-1", table_name: "Mesa 1", status: "entregue", total: 30 },
      { id: "order-2", table_name: "Mesa 1", status: "cancelado", total: 20 },
      { id: "order-3", table_name: "Mesa 1", status: "preparando", total: 12 },
    ]);

    expect(result[0].total).toBe(12);
    expect(result[0].orderCount).toBe(1);
  });

  it("mantém todas as mesas na lista, mesmo sem valor a receber", () => {
    const result = getTableReceivables(tables, []);

    expect(result).toHaveLength(2);
    expect(result.map((item) => item.total)).toEqual([0, 0]);
  });
});
