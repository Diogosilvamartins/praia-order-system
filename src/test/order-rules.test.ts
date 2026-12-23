import { describe, expect, it } from "vitest";
import { missingForMinimum, serviceFee } from "@/lib/order-rules";

describe("taxa de serviço", () => {
  it("aplica o percentual do estabelecimento sobre o consumo", () => {
    expect(serviceFee(100, 10)).toBe(10);
    expect(serviceFee(59.9, 12.5)).toBe(7.49);
  });
  it("não cobra nada com taxa zero ou sem consumo", () => {
    expect(serviceFee(100, 0)).toBe(0);
    expect(serviceFee(0, 10)).toBe(0);
  });
});

describe("pedido mínimo", () => {
  it("mostra quanto falta para atingir o mínimo", () => {
    expect(missingForMinimum(18.5, 30)).toBe(11.5);
  });
  it("libera quando atinge o mínimo ou não há mínimo", () => {
    expect(missingForMinimum(30, 30)).toBe(0);
    expect(missingForMinimum(5, 0)).toBe(0);
  });
});

describe("fim do teste grátis", () => {
  it("avisa o cliente que o estabelecimento não está recebendo pedidos", async () => {
    const { orderBlockMessage } = await import("@/lib/order-rules");
    expect(orderBlockMessage({ message: "trial_expired" })).toBe("Este estabelecimento não está recebendo novos pedidos no momento.");
  });
});

describe("conta em pagamento", () => {
  it("explica por que aguardar antes de enviar novos pedidos", async () => {
    const { orderBlockMessage } = await import("@/lib/order-rules");
    expect(orderBlockMessage({ message: "bill_payment_in_progress" })).toBe("A conta está em pagamento. Conclua o atendimento antes de enviar novos pedidos.");
  });
});
