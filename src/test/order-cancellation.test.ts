import { describe, expect, it } from "vitest";
import { canRequestOrderCancellation } from "@/lib/order-cancellation";

describe("solicitação de cancelamento pelo cliente", () => {
  const order = (status: string) => ({ status, order_items: [{ guest_id: "ana" }] });
  it.each(["novo", "preparando", "pronto"])("permite solicitar antes da entrega: %s", (status) => {
    expect(canRequestOrderCancellation(order(status), "ana")).toBe(true);
  });
  it.each(["entregue", "cancelado"])("não permite solicitar após entrega ou cancelamento: %s", (status) => {
    expect(canRequestOrderCancellation(order(status), "ana")).toBe(false);
  });
  it("não permite cancelar pedido de outro ocupante", () => {
    expect(canRequestOrderCancellation(order("novo"), "bruno")).toBe(false);
    expect(canRequestOrderCancellation({ status: "novo", order_items: [{ guest_id: "ana" }, { guest_id: "bruno" }] }, "ana")).toBe(false);
  });
  it("não oferece cancelamento de pedido pago", () => {
    expect(canRequestOrderCancellation({ ...order("pronto"), payment_method: "pix" }, "ana")).toBe(false);
  });
});