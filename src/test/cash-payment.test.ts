import { describe, expect, it } from "vitest";
import { cashChange } from "@/lib/cash-payment";
describe("recebimento em dinheiro pelo garçom", () => {
  it("calcula troco exato em centavos", () => { expect(cashChange(5590, "100,00")).toEqual({ receivedCents: 10000, changeCents: 4410 }); });
  it("aceita valor exato sem troco", () => { expect(cashChange(5590, "55,90")).toEqual({ receivedCents: 5590, changeCents: 0 }); });
  it("não permite confirmar dinheiro insuficiente", () => { expect(cashChange(5590, "55,89")).toBeNull(); });
  it("recusa valores inválidos", () => { for (const value of ["", "-100", "abc", "55,901", "99999999999"]) expect(cashChange(5590, value)).toBeNull(); });
});