// Regras da mensalidade do sistema (sem dependências, para poder ser testado).

// ---- Planos ----
// Os planos (preço, recursos e limite de IA) ficam na tabela `plans`; aqui só as regras.
export const PLAN_IDS = ["essencial", "profissional", "completo"] as const;
export type PlanId = typeof PLAN_IDS[number];
export type PlanFeature = "ai" | "instagram" | "stock";

/** No período grátis (sem plano escolhido) o estabelecimento usa o plano completo. */
export const TRIAL_PLAN: PlanId = "completo";

export const isPlanId = (v: unknown): v is PlanId => PLAN_IDS.includes(v as PlanId);
export const effectivePlanId = (tier: string | null | undefined): PlanId => (isPlanId(tier) ? tier : TRIAL_PLAN);

export interface PlanLike { has_ai: boolean; has_instagram: boolean; has_stock: boolean; ai_monthly_limit: number }

export function planAllows(plan: PlanLike | null | undefined, feature: PlanFeature): boolean {
  if (!plan) return false;
  return feature === "ai" ? plan.has_ai : feature === "instagram" ? plan.has_instagram : plan.has_stock;
}

/** Usos de IA que ainda restam no mês. */
export function aiUsesLeft(plan: PlanLike | null | undefined, used: number): number {
  if (!planAllows(plan, "ai")) return 0;
  return Math.max(0, plan!.ai_monthly_limit - used);
}

export function parseMonthlyPrice(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}
export const BLOCK_AFTER_OVERDUE = 2; // bloqueia a partir da 2ª mensalidade atrasada
export const GRACE_DAYS = 5; // tolerância para cobranças sem data de vencimento

// teste_encerrado: período grátis acabou sem plano ativado; o painel abre, mas novos pedidos ficam bloqueados.
export type SubscriptionStatus = "sem_assinatura" | "teste" | "teste_encerrado" | "em_dia" | "atrasada" | "bloqueada";

// ---- Período grátis de um estabelecimento novo ----
export const TRIAL_DAYS = 30; // dias de uso antes da primeira mensalidade

/** Fim do período grátis: a data definida para o estabelecimento ou 30 dias depois do cadastro. */
export function trialEndsAt(createdSec: number, customEndSec: number | null = null): number {
  return customEndSec ?? createdSec + TRIAL_DAYS * 86400;
}

/** Dias que restam do período grátis (o dia em curso conta). */
export function trialDaysLeft(trialEndSec: number, nowSec: number): number {
  return Math.max(0, Math.ceil((trialEndSec - nowSec) / 86400));
}

/** Sem nenhuma mensalidade paga, os novos pedidos são bloqueados quando o período grátis termina. */
export function isTrialExpired(hasPaidAccess: boolean, trialEndSec: number, nowSec: number): boolean {
  return !hasPaidAccess && trialEndSec < nowSec;
}

export interface InvoiceLike {
  status: string | null;
  due_date: number | null; // segundos
  created: number; // segundos
}

export function isInvoiceOverdue(inv: InvoiceLike, nowSec: number): boolean {
  if (inv.status === "uncollectible") return true;
  if (inv.status !== "open") return false;
  if (inv.due_date) return inv.due_date < nowSec;
  return inv.created < nowSec - GRACE_DAYS * 86400;
}

export function countOverdue(invoices: InvoiceLike[], nowSec: number): number {
  return invoices.filter((i) => isInvoiceOverdue(i, nowSec)).length;
}

export function shouldBlock(overdueCount: number, canceledForNonPayment = false): boolean {
  return overdueCount >= BLOCK_AFTER_OVERDUE || canceledForNonPayment;
}

export function deriveStatus(
  hasSubscription: boolean,
  overdueCount: number,
  canceledForNonPayment = false,
): SubscriptionStatus {
  if (shouldBlock(overdueCount, canceledForNonPayment)) return "bloqueada";
  if (overdueCount > 0) return "atrasada";
  return hasSubscription ? "em_dia" : "sem_assinatura";
}

// ---- Mensalidade paga por Pix (InfinitePay) ----
// O Pix não é cobrado sozinho: cada pagamento vale um ciclo (30 ou 365 dias), e o sistema guarda até quando está pago.

/** Conta InfinitePay do desenvolvedor, que recebe a mensalidade (InfiniteTag sem o $). */
export const PLATFORM_INFINITEPAY_HANDLE = "diogo-silva-gdd";

const addMonths = (sec: number, n: number) => {
  const d = new Date(sec * 1000);
  d.setUTCMonth(d.getUTCMonth() + n);
  return Math.floor(d.getTime() / 1000);
};

/** Mensalidades de Pix atrasadas: uma ao vencer o período pago e mais uma a cada mês sem pagar. */
export function countPixOverdue(paidUntilSec: number | null, nowSec: number): number {
  if (!paidUntilSec) return 0;
  let count = 0;
  for (let d = paidUntilSec; d < nowSec && count < 24; d = addMonths(d, 1)) count++;
  return count;
}

// ---- Ciclo de cobrança ----
export const BILLING_CYCLES = ["monthly", "annual"] as const;
export type BillingCycle = typeof BILLING_CYCLES[number];
export const isBillingCycle = (v: unknown): v is BillingCycle => BILLING_CYCLES.includes(v as BillingCycle);

/** No plano anual cobram-se 10 mensalidades por 12 meses (2 meses grátis). */
export const ANNUAL_MONTHS_CHARGED = 10;
/** Dias de acesso que cada pagamento libera. */
export const CYCLE_DAYS: Record<BillingCycle, number> = { monthly: 30, annual: 365 };

/** Valor cobrado no ciclo: a mensalidade ou o total do ano. */
export function cyclePriceCents(monthlyCents: number, cycle: BillingCycle): number {
  return cycle === "annual" ? monthlyCents * ANNUAL_MONTHS_CHARGED : monthlyCents;
}

/** Quanto o ciclo custa por mês (no anual, o total dividido por 12, sem arredondar para cima). */
export function monthlyEquivalentCents(monthlyCents: number, cycle: BillingCycle): number {
  return cycle === "annual" ? Math.floor(cyclePriceCents(monthlyCents, cycle) / 12) : monthlyCents;
}

/** Novo "pago até" depois de um Pix: +30 dias (mensal) ou +365 dias (anual). Quem está atrasado quita primeiro o atraso (no máximo duas). */
export function extendPaidUntil(paidUntilSec: number | null, nowSec: number, cycle: BillingCycle = "monthly"): number {
  const base = Math.max(paidUntilSec ?? nowSec, addMonths(nowSec, -BLOCK_AFTER_OVERDUE));
  return base + CYCLE_DAYS[cycle] * 86400;
}
