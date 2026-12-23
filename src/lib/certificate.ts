// Situação do certificado digital A1 do estabelecimento.
export type CertificateStatus = "none" | "active" | "expired";

const DAY_MS = 24 * 60 * 60 * 1000;

export function certificateStatus(validUntil: string | null | undefined, now: Date = new Date()): CertificateStatus {
  if (!validUntil) return "none";
  const end = new Date(validUntil).getTime();
  if (Number.isNaN(end)) return "none";
  return end > now.getTime() ? "active" : "expired";
}

/** Dias inteiros até o vencimento (0 quando já venceu ou não há certificado). */
export function certificateDaysLeft(validUntil: string | null | undefined, now: Date = new Date()): number {
  if (certificateStatus(validUntil, now) !== "active") return 0;
  return Math.ceil((new Date(validUntil!).getTime() - now.getTime()) / DAY_MS);
}
