import { describe, it, expect } from "vitest";
import { isTrialExpired, trialEndsAt, TRIAL_DAYS, countOverdue, countPixOverdue, deriveStatus, extendPaidUntil, parseMonthlyPrice, shouldBlock, effectivePlanId, planAllows, aiUsesLeft, trialDaysLeft, cyclePriceCents, monthlyEquivalentCents } from "../../supabase/functions/subscription/rules";

const now = 1_800_000_000;
const day = 86400;

describe("mensalidade do sistema", () => {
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

describe("planos e recursos", () => {
  const essencial = { has_ai: false, has_instagram: false, has_stock: false, has_fiscal: false, ai_monthly_limit: 0 };
  const profissional = { has_ai: true, has_instagram: true, has_stock: false, has_fiscal: true, ai_monthly_limit: 30 };
  const completo = { has_ai: true, has_instagram: true, has_stock: true, has_fiscal: true, ai_monthly_limit: 150 };

  it("Essencial não tem IA, Instagram nem Estoque/CMV", () => {
    for (const f of ["ai", "instagram", "stock"] as const) expect(planAllows(essencial, f)).toBe(false);
  });

  it("Profissional tem IA e Instagram, sem Estoque/CMV", () => {
    expect(planAllows(profissional, "ai")).toBe(true);
    expect(planAllows(profissional, "instagram")).toBe(true);
    expect(planAllows(profissional, "stock")).toBe(false);
    expect(planAllows(profissional, "fiscal")).toBe(true);
    expect(planAllows(essencial, "fiscal")).toBe(false);
  });

  it("Completo tem tudo", () => {
    for (const f of ["ai", "instagram", "stock"] as const) expect(planAllows(completo, f)).toBe(true);
  });

  it("sem plano conhecido, nada é liberado", () => {
    expect(planAllows(null, "ai")).toBe(false);
  });

  it("conta os usos de IA que restam no mês", () => {
    expect(aiUsesLeft(profissional, 0)).toBe(30);
    expect(aiUsesLeft(profissional, 30)).toBe(0);
    expect(aiUsesLeft(profissional, 45)).toBe(0);
    expect(aiUsesLeft(completo, 30)).toBe(120);
    expect(aiUsesLeft(essencial, 0)).toBe(0);
  });

  it("no período grátis vale o plano completo", () => {
    expect(effectivePlanId(null)).toBe("completo");
    expect(effectivePlanId("essencial")).toBe("essencial");
    expect(effectivePlanId("qualquer")).toBe("completo");
  });
});

describe("barra do teste grátis", () => {
  it("mostra quantos dias restam dos 30 dias", () => {
    const end = trialEndsAt(now);
    expect(trialDaysLeft(end, now)).toBe(30);
    expect(trialDaysLeft(end, now + 29 * day + 3600)).toBe(1);
    expect(trialDaysLeft(end, now + 31 * day)).toBe(0);
  });
});

describe("cobrança anual (2 meses grátis)", () => {
  it("cobra 10 mensalidades por ano", () => {
    expect(cyclePriceCents(7990, "annual")).toBe(79900);
    expect(cyclePriceCents(14990, "annual")).toBe(149900);
    expect(cyclePriceCents(24990, "annual")).toBe(249900);
    expect(cyclePriceCents(7990, "monthly")).toBe(7990);
  });

  it("mostra o valor equivalente por mês", () => {
    expect(monthlyEquivalentCents(7990, "annual")).toBe(6658);
    expect(monthlyEquivalentCents(14990, "annual")).toBe(12491);
    expect(monthlyEquivalentCents(24990, "annual")).toBe(20825);
    expect(monthlyEquivalentCents(14990, "monthly")).toBe(14990);
  });

  it("renova +30 dias no mensal e +365 dias no anual", () => {
    expect(extendPaidUntil(null, now, "monthly")).toBe(now + 30 * day);
    expect(extendPaidUntil(null, now, "annual")).toBe(now + 365 * day);
    expect(extendPaidUntil(now + 10 * day, now, "annual")).toBe(now + 375 * day);
  });
});
