// Regras da mensalidade do sistema (sem dependências, para poder ser testado).

export const MONTHLY_PRICE_CENTS = 100; // R$ 1,00 — valor de TESTE; o preço real é 19990 (R$ 199,90)
export const MONTHLY_PRICE_SETTING = "subscription_price_cents";

export function getMonthlyPriceCents(saved: string | null | undefined): number {
  const cents = Number(saved);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : MONTHLY_PRICE_CENTS;
}

export function parseMonthlyPrice(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}
export const BLOCK_AFTER_OVERDUE = 2; // bloqueia a partir da 2ª mensalidade atrasada
export const GRACE_DAYS = 5; // tolerância para cobranças sem data de vencimento

export type SubscriptionStatus = "sem_assinatura" | "teste" | "em_dia" | "atrasada" | "bloqueada";

// ---- Período grátis de um estabelecimento novo ----
export const TRIAL_DAYS = 30; // dias de uso antes da primeira mensalidade

/** Fim do período grátis: a data definida para o estabelecimento ou 30 dias depois do cadastro. */
export function trialEndsAt(createdSec: number, customEndSec: number | null = null): number {
  return customEndSec ?? createdSec + TRIAL_DAYS * 86400;
}

/** Sem nenhuma mensalidade paga, o estabelecimento é bloqueado quando o período grátis termina. */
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
// O Pix não é cobrado sozinho: cada pagamento vale um mês, e o sistema guarda até quando está pago.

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

/** Novo "pago até" depois de um Pix: mais um mês. Quem está atrasado quita primeiro o atraso (no máximo duas). */
export function extendPaidUntil(paidUntilSec: number | null, nowSec: number): number {
  const base = Math.max(paidUntilSec ?? nowSec, addMonths(nowSec, -BLOCK_AFTER_OVERDUE));
  return addMonths(base, 1);
}
