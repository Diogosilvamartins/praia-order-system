// Regras de valor do pedido e da conta, usadas pelas telas do cliente e da equipe.

/** Taxa de serviço em reais sobre o consumo, arredondada em centavos. */
export function serviceFee(subtotal: number, percent: number | null | undefined) {
  const pct = Number(percent ?? 0);
  if (!Number.isFinite(pct) || pct <= 0 || subtotal <= 0) return 0;
  return Math.round(subtotal * pct) / 100;
}

/** Quanto falta para o pedido mínimo; 0 quando já atingiu ou não há mínimo. */
export function missingForMinimum(subtotal: number, minimum: number | null | undefined) {
  const min = Number(minimum ?? 0);
  if (!Number.isFinite(min) || min <= 0) return 0;
  return Math.max(0, Math.round((min - subtotal) * 100) / 100);
}

/** Mensagem para o cliente quando o banco recusa o pedido por uma regra do estabelecimento. */
export function orderBlockMessage(error: unknown): string | null {
  const message = (error as { message?: string })?.message ?? "";
  if (message.includes("bill_payment_in_progress")) return "A conta está em pagamento. Conclua o atendimento antes de enviar novos pedidos.";
  if (message.includes("trial_expired")) return "Este estabelecimento não está recebendo novos pedidos no momento.";
  if (message.includes("tenant_closed")) return "Estabelecimento fechado. Não é possível enviar pedidos agora.";
  if (message.includes("below_minimum")) return "O pedido ainda não atingiu o valor mínimo.";
  if (message.includes("item_unavailable")) return "Um dos itens não está mais disponível.";
  return null;
}
