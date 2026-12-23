import { describe, expect, it } from "vitest";
import { backOrigin, isApprovedFor, isTestAccount, PUBLISHED_ORIGIN, webhookPaymentId } from "../../supabase/functions/_shared/mercadopago-rules";

const charge = { id: "5b1f6f0e-3c1a-4a52-9d0c-2f6f1f1a9b11", amount_cents: 14990 };
const payment = { status: "approved", external_reference: charge.id, currency_id: "BRL", transaction_amount: 149.9 };

describe("pagamento confirmado pelo Mercado Pago", () => {
  it("vale quando está aprovado, é desta cobrança e tem o valor exato", () => {
    expect(isApprovedFor(payment, charge)).toBe(true);
  });
  it("não vale pendente, de outra cobrança, com outro valor ou em outra moeda", () => {
    expect(isApprovedFor({ ...payment, status: "pending" }, charge)).toBe(false);
    expect(isApprovedFor({ ...payment, external_reference: "outra" }, charge)).toBe(false);
    expect(isApprovedFor({ ...payment, transaction_amount: 1 }, charge)).toBe(false);
    expect(isApprovedFor({ ...payment, currency_id: "ARS" }, charge)).toBe(false);
    expect(isApprovedFor(null, charge)).toBe(false);
  });
});

describe("aviso do Mercado Pago", () => {
  it("lê o pagamento nas duas formas de aviso", () => {
    expect(webhookPaymentId(new URLSearchParams("type=payment&data.id=123456"))).toBe("123456");
    expect(webhookPaymentId(new URLSearchParams("topic=payment&id=987"))).toBe("987");
    expect(webhookPaymentId(new URLSearchParams(""), { type: "payment", data: { id: 55 } })).toBe("55");
  });
  it("ignora outros avisos e ids que não são só dígitos", () => {
    expect(webhookPaymentId(new URLSearchParams("topic=merchant_order&id=987"))).toBeNull();
    expect(webhookPaymentId(new URLSearchParams("type=payment&data.id=12/../users/me"))).toBeNull();
    expect(webhookPaymentId(new URLSearchParams("type=payment"))).toBeNull();
  });
});

describe("endereço de volta do pagamento", () => {
  const hosts = ["beachserve.lovable.app"];
  it("usa o endereço do navegador só quando é o do sistema", () => {
    expect(backOrigin("https://beachserve.lovable.app", hosts)).toBe("https://beachserve.lovable.app");
  });
  it("cai no endereço publicado para pré-visualização, localhost e endereços de fora", () => {
    expect(backOrigin("https://id-preview--abc.lovable.app", hosts)).toBe(PUBLISHED_ORIGIN);
    expect(backOrigin("http://localhost:8080", hosts)).toBe(PUBLISHED_ORIGIN);
    expect(backOrigin("https://evil.lovable.app", hosts)).toBe(PUBLISHED_ORIGIN);
    expect(backOrigin(null, hosts)).toBe(PUBLISHED_ORIGIN);
  });
});

describe("conta de teste", () => {
  it("reconhece conta de teste pelo cadastro ou pelo token", () => {
    expect(isTestAccount({ tags: ["normal", "test_user"] })).toBe(true);
    expect(isTestAccount({ tags: ["normal"] }, "TEST-123")).toBe(true);
    expect(isTestAccount({ tags: ["normal"] }, "APP_USR-123")).toBe(false);
  });
});

import { cardStatusMessage, GUEST_EMAIL_DOMAIN, resolvePayerEmail, technicalPayerEmail } from "../../supabase/functions/_shared/mercadopago-rules";

describe("e-mail do pagador sem cadastro", () => {
  it("usa o e-mail do cliente quando ele informa", () => {
    expect(resolvePayerEmail({ email: " ana@email.com ", phone: "(11) 98888-7777", id: "abc" })).toBe("ana@email.com");
  });
  it("sem e-mail, monta um e-mail técnico válido com o telefone", () => {
    const email = resolvePayerEmail({ email: "", phone: "(11) 98888-7777", id: "abc" });
    expect(email).toBe(`cliente.11988887777@${GUEST_EMAIL_DOMAIN}`);
    expect(email).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  });
  it("sem e-mail e sem telefone, usa o código da cobrança", () => {
    expect(technicalPayerEmail(null, "0f8fad5b-d9cb-469f-a165-70867728950e")).toBe(`cliente.0f8fad5bd9cb469f@${GUEST_EMAIL_DOMAIN}`);
  });
  it("garçom e caixa: vale o e-mail de quem atende", () => {
    expect(resolvePayerEmail({ staffEmail: "garcom@bar.com", id: "abc" })).toBe("garcom@bar.com");
  });
});

describe("resposta do cartão", () => {
  it("explica a recusa e pede para não pagar de novo quando fica em análise", () => {
    expect(cardStatusMessage("rejected", "cc_rejected_insufficient_amount")).toContain("limite");
    expect(cardStatusMessage("in_process", "pending_contingency")).toContain("não pague de novo");
    expect(cardStatusMessage("approved", "accredited")).toBe("Pagamento aprovado!");
  });
});
