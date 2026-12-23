import { describe, expect, it } from "vitest";
import { hasGuestBalance, splitItemCents } from "@/lib/bill-split";
import { settleOrderCharge, undoOrderCharge } from "../../supabase/functions/_shared/mercadopago-orders";
describe("divisão por pessoa", () => {
  it("só permite fechar depois que os dois pagaram suas partes", () => {
    expect(hasGuestBalance([{ total_cents: 550, paid_cents: 550 }, { total_cents: 550, paid_cents: 0 }])).toBe(true);
    expect(hasGuestBalance([{ total_cents: 550, paid_cents: 550 }, { total_cents: 550, paid_cents: 550 }])).toBe(false);
  });
  it("cada um pode pagar seu próprio produto", () => expect(splitItemCents(1800, ["ana"])).toEqual({ ana: 1800 }));
  it("transfere o produto inteiro para o nome escolhido", () => expect(splitItemCents(1800, ["bruno"])).toEqual({ bruno: 1800 }));
  it("divide igualmente entre ocupantes sem perder centavos", () => expect(splitItemCents(1001, ["bruno", "ana"])).toEqual({ ana: 501, bruno: 500 }));
  it("compartilha apenas o produto escolhido", () => {
    const shared = splitItemCents(900, ["ana", "bruno"]);
    const individual = splitItemCents(700, ["ana"]);
    expect(shared.ana + individual.ana).toBe(1150);
    expect(shared.bruno).toBe(450);
  });
  it("pagar ou estornar uma parte não marca os pedidos dos outros", async () => {
    const admin = { from: () => { throw new Error("Não deve alterar pedidos"); }, rpc: async (name: string) => { expect(name).toBe("settle_guest_bill"); return { error: null }; } };
    expect(await settleOrderCharge(admin, { payload: { guestId: "ana", orderIds: ["pedido"] } })).toBeNull();
    await undoOrderCharge(admin, { payload: { guestId: "ana", orderIds: ["pedido"] } });
  });
});
