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
