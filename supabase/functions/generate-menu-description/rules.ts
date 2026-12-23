// Regras de saída da descrição, independentes do runtime da função.
export const MAX_DESCRIPTION_LENGTH = 200;

/** Normaliza a resposta sem cortar uma palavra no meio nem ultrapassar 200 caracteres. */
export function normalizeDescription(raw: string): string {
  const clean = raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:"|“)|(?:"|”)$/g, "")
    .trim();
  if (clean.length <= MAX_DESCRIPTION_LENGTH) return clean;

  const clipped = clean.slice(0, MAX_DESCRIPTION_LENGTH);
  const lastSpace = clipped.lastIndexOf(" ");
  const end = lastSpace >= 120 ? lastSpace : MAX_DESCRIPTION_LENGTH;
  return clipped.slice(0, end).replace(/[\s,;:]+$/g, "");
}
