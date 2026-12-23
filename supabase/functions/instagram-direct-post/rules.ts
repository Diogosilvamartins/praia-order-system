// Regras da publicação no Instagram, sem dependências (testadas em src/test).

/** Limite de legenda aceito pelo Instagram. */
export const MAX_CAPTION_LENGTH = 2200;

export function normalizeCaption(raw: string): string {
  const text = raw.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim().replace(/^["“”']+|["“”']+$/g, "").trim();
  return text.length <= MAX_CAPTION_LENGTH ? text : text.slice(0, MAX_CAPTION_LENGTH).trimEnd();
}

/** Data e hora cheia no horário de Brasília (UTC-3, sem horário de verão). */
export function localDateAndHour(now: Date): { date: string; hour: number } {
  const local = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  return { date: local.toISOString().slice(0, 10), hour: local.getUTCHours() };
}

/** Postagem automática: uma por dia, a partir do horário escolhido. */
export function isAutoPostDue(preferredTime: string, lastPostedOn: string | null, now: Date): boolean {
  const { date, hour } = localDateAndHour(now);
  if (lastPostedOn && lastPostedOn >= date) return false;
  return hour >= Number(preferredTime.slice(0, 2));
}

/** Tokens do login pelo Instagram (IG...) usam outro endereço que os de página do Facebook. */
export const graphHost = (token: string) =>
  token.startsWith("IG") ? "https://graph.instagram.com" : "https://graph.facebook.com";
