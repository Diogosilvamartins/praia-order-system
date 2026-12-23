import { describe, it, expect } from "vitest";
import { isTrialExpired, trialEndsAt, TRIAL_DAYS, countOverdue, countPixOverdue, deriveStatus, extendPaidUntil, getMonthlyPriceCents, parseMonthlyPrice, MONTHLY_PRICE_CENTS, shouldBlock } from "../../supabase/functions/subscription/rules";

const now = 1_800_000_000;
const day = 86400;

describe("mensalidade do sistema", () => {
  it("usa o valor salvo para a mensalidade", () => {
    expect(getMonthlyPriceCents("19990")).toBe(19990);
    expect(getMonthlyPriceCents("100")).toBe(100);
  });

  it("mantém o valor de teste enquanto não há configuração válida", () => {
    for (const value of [null, undefined, "", "0", "-100", "abc", "100.5"]) {
      expect(getMonthlyPriceCents(value)).toBe(100);
    }
  });

  it("converte reais com vírgula ou ponto para centavos", () => {
    expect(parseMonthlyPrice("199,90")).toBe(19990);
    expect(parseMonthlyPrice("1.00")).toBe(100);
    expect(parseMonthlyPrice(" 10,5 ")).toBe(1050);
  });

  it("rejeita valores vazios, negativos, zero ou com mais de duas casas", () => {
    for (const value of ["", "0", "-1", "1,001", "abc", "1.000,00"]) {
      expect(parseMonthlyPrice(value)).toBeNull();
    }
  });
  it("custa R$ 1,00 (valor de teste; o real é R$ 199,90)", () => {
    expect(MONTHLY_PRICE_CENTS).toBe(100);
  });

  it("não bloqueia com uma mensalidade atrasada", () => {
    expect(shouldBlock(1)).toBe(false);
    expect(deriveStatus(true, 1)).toBe("atrasada");
  });

  it("bloqueia na segunda mensalidade atrasada", () => {
    expect(shouldBlock(2)).toBe(true);
    expect(deriveStatus(true, 2)).toBe("bloqueada");
  });

  it("conta só cobranças vencidas e não pagas", () => {
    const invoices = [
      { status: "paid", due_date: now - 40 * day, created: now - 45 * day },
      { status: "open", due_date: now - 31 * day, created: now - 35 * day },
      { status: "open", due_date: now - 1 * day, created: now - 5 * day },
      { status: "open", due_date: now + 3 * day, created: now - 1 * day },
    ];
    expect(countOverdue(invoices, now)).toBe(2);
  });

  it("Pix: em dia até o fim do mês pago, atrasada depois, bloqueada com duas atrasadas", () => {
    expect(countPixOverdue(null, now)).toBe(0);
    expect(countPixOverdue(now + 3 * day, now)).toBe(0);
    expect(countPixOverdue(now - 3 * day, now)).toBe(1);
    expect(shouldBlock(countPixOverdue(now - 3 * day, now))).toBe(false);
    expect(shouldBlock(countPixOverdue(now - 40 * day, now))).toBe(true);
  });

  it("Pix: cada pagamento vale um mês e duas mensalidades quitam o bloqueio", () => {
    const first = extendPaidUntil(null, now);
    expect(countPixOverdue(first, now)).toBe(0);
    expect(countPixOverdue(first, now + 32 * day)).toBe(1);
    const one = extendPaidUntil(now - 40 * day, now);
    expect(countPixOverdue(one, now)).toBe(1);
    expect(countPixOverdue(extendPaidUntil(one, now), now)).toBe(0);
  });
});

describe("período grátis do estabelecimento novo", () => {
  it("dura 30 dias a partir do cadastro", () => {
    expect(TRIAL_DAYS).toBe(30);
    expect(trialEndsAt(now)).toBe(now + 30 * day);
  });
  it("respeita a data definida para o estabelecimento", () => {
    expect(trialEndsAt(now, now + 45 * day)).toBe(now + 45 * day);
  });
  it("sem mensalidade paga, bloqueia só depois dos 30 dias", () => {
    const end = trialEndsAt(now);
    expect(isTrialExpired(false, end, now + 29 * day)).toBe(false);
    expect(isTrialExpired(false, end, now + 31 * day)).toBe(true);
  });
  it("quem já paga não é bloqueado pelo fim do período grátis", () => {
    expect(isTrialExpired(true, trialEndsAt(now), now + 400 * day)).toBe(false);
  });
});
