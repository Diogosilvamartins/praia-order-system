import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import BillReview from "@/components/garcom/BillReview";
import type { DbOrder } from "@/hooks/use-orders";

const order = (id: string, status: DbOrder["status"], total: number): DbOrder => ({
  id, status, total, order_number: Number(id), table_name: "Mesa 1", created_at: "2026-12-23", updated_at: "2026-12-23",
  order_items: [{ id, order_id: id, menu_item_id: id, quantity: 2, unit_price: total / 2, notes: "Sem gelo", menu_items: { id, name: `Produto ${id}`, description: "", price: total / 2 } }],
});

describe("conferência do consumo solicitado pelo cliente", () => {
  it("mostra a parte e confirmação de cada nome para o garçom", () => {
    const markup = renderToStaticMarkup(<BillReview orders={[]} feePercent={0} bill={{ table_id: "mesa", total_cents: 1100, guests: [
      { id: "ana", name: "Ana", subtotal_cents: 500, fee_cents: 50, total_cents: 550, paid_cents: 550, pending: false },
      { id: "bruno", name: "Bruno", subtotal_cents: 500, fee_cents: 50, total_cents: 550, paid_cents: 0, pending: false },
    ] }} />);
    expect(markup).toContain("Conferência por pessoa");
    expect(markup).toContain("Ana"); expect(markup).toContain("Bruno");
    expect(markup).toContain("Pago"); expect(markup).toContain("A pagar");
  });
  it("inclui todas as rodadas, inclusive entregues, e exclui canceladas", () => {
    const markup = renderToStaticMarkup(<BillReview orders={[order("1", "entregue", 20), order("2", "novo", 30), order("3", "cancelado", 90)]} feePercent={10} />);
    expect(markup).toContain("2x Produto 1");
    expect(markup).toContain("2x Produto 2");
    expect(markup).not.toContain("2x Produto 3");
    expect(markup).toContain("55,00");
    expect(markup).toContain("Taxa de serviço (10%)");
  });
});