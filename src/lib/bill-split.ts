/** Divide centavos sem perder ou duplicar centavos, com desempate estável por ID. */
export function splitItemCents(cents: number, guests: string[]): Record<string, number> {
  const ids = [...new Set(guests)].sort();
  if (!ids.length) return {};
  const base = Math.floor(cents / ids.length);
  const remainder = cents % ids.length;
  return Object.fromEntries(ids.map((id, index) => [id, base + (index < remainder ? 1 : 0)]));
}

/** Só libera uma conta dividida quando não resta saldo de nenhum ocupante. */
export function hasGuestBalance(guests: { total_cents: number; paid_cents: number }[]) {
  return guests.some((guest) => guest.paid_cents < guest.total_cents);
}

export type ShareInput = { guestId: string; amountCents?: number | null };

/**
 * Parte de cada pessoa em um produto. Quem tem valor definido paga esse valor;
 * o restante é repartido igualmente entre os demais. Devolve null quando o rateio é inválido.
 */
export function shareParts(cents: number, shares: ShareInput[]): Record<string, number> | null {
  if (!shares.length || new Set(shares.map((s) => s.guestId)).size !== shares.length) return null;
  const fixed = shares.filter((s) => s.amountCents != null);
  if (fixed.some((s) => !Number.isInteger(s.amountCents) || s.amountCents! < 0)) return null;
  const fixedSum = fixed.reduce((sum, s) => sum + s.amountCents!, 0);
  const free = shares.filter((s) => s.amountCents == null).map((s) => s.guestId);
  if (fixedSum > cents || (!free.length && fixedSum !== cents)) return null;
  return { ...Object.fromEntries(fixed.map((s) => [s.guestId, s.amountCents!])), ...splitItemCents(cents - fixedSum, free) };
}

/** "12,50" -> 1250; vazio -> null (sem valor definido); texto inválido -> undefined. */
export function parseShareAmount(text: string): number | null | undefined {
  const normalized = text.trim().replace(",", ".");
  if (!normalized) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return undefined;
  return Math.round(Number(normalized) * 100);
}
