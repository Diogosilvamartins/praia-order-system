// Regras da mensalidade do sistema (sem dependências, para poder ser testado).

export const MONTHLY_PRICE_CENTS = 19990; // R$ 199,90
export const BLOCK_AFTER_OVERDUE = 2; // bloqueia a partir da 2ª mensalidade atrasada
export const GRACE_DAYS = 5; // tolerância para cobranças sem data de vencimento

export type SubscriptionStatus = "sem_assinatura" | "em_dia" | "atrasada" | "bloqueada";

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
