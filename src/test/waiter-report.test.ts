import { describe, expect, it } from "vitest";
import { rankWaiters, waiterReportTotals, type WaiterReportRow } from "@/lib/waiter-report";

const row = (waiter_id: string | null, name: string, attendances: number, consumption_cents: number, received_fee_cents: number): WaiterReportRow => ({
  waiter_id, name, attendances, consumption_cents, received_fee_cents, quantity: attendances, expected_fee_cents: consumption_cents / 10,
});

describe("relatório de atendimento individual dos garçons", () => {
  it("mantém valores separados para dois garçons que atenderam a mesma mesa", () => {
    const rows = [row("ana", "Ana", 1, 5000, 500), row("bruno", "Bruno", 1, 3000, 300)];
    const ranked = rankWaiters(rows);
    expect(ranked.map((r) => [r.name, r.received_fee_cents])).toEqual([["Ana", 500], ["Bruno", 300]]);
    expect(waiterReportTotals(rows).attributed_fee_cents).toBe(800);
  });
  it("destaca quem fez mais atendimentos, não quem vendeu mais", () => {
    const rows = [row("ana", "Ana", 2, 5000, 500), row("bruno", "Bruno", 3, 3000, 300)];
    expect(rankWaiters(rows)[0].name).toBe("Bruno");
  });
  it("não converte taxa prevista em recebimento", () => {
    expect(waiterReportTotals([row("ana", "Ana", 1, 5000, 0)]).attributed_fee_cents).toBe(0);
  });
  it("não entrega taxa sem identificação a outro garçom", () => {
    const totals = waiterReportTotals([row("ana", "Ana", 1, 5000, 500), row(null, "Sem garçom", 1, 3000, 300)]);
    expect(totals.received_fee_cents).toBe(800);
    expect(totals.attributed_fee_cents).toBe(500);
  });
});