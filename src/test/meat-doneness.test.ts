import { describe, expect, it } from "vitest";
import { MEAT_DONENESS, customerOrderItem } from "@/lib/meat-doneness";
import { orderSignature } from "@/lib/request-id";
describe("ponto da carne no pedido do cliente", () => {
  it.each(MEAT_DONENESS)("envia %s nas observações do item", doneness => {
    expect(customerOrderItem({ id: "carne", quantity: 2, doneness })).toEqual({ menu_item_id: "carne", quantity: 2, notes: `Ponto da carne: ${doneness}` });
  });
  it("não adiciona observações quando não informado", () => {
    expect(customerOrderItem({ id: "bebida", quantity: 1 }).notes).toBeNull();
  });
  it("mudar o ponto muda a identificação do envio", () => {
    expect(orderSignature("mesa", [customerOrderItem({ id: "carne", quantity: 1, doneness: "Mal passado" })])).not.toBe(orderSignature("mesa", [customerOrderItem({ id: "carne", quantity: 1, doneness: "Bem passado" })]));
  });
});
