/** Mensagem e código que uma função do servidor devolveu junto com o erro. */
export async function functionErrorBody(error: unknown): Promise<{ error?: string; code?: string } | null> {
  const body = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null);
  return body && typeof body === "object" ? body : null;
}
