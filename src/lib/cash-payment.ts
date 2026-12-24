export function cashChange(amountCents: number, received: string) {
  const normalized = received.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  if (!Number.isSafeInteger(cents) || cents > 2147483647 || cents < amountCents) return null;
  return { receivedCents: cents, changeCents: cents - amountCents };
}