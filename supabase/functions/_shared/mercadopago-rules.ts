// Regras do Mercado Pago sem dependências (testadas em src/test).

/** Endereço publicado do sistema: o Mercado Pago só aceita voltar para um endereço público https. */
export const PUBLISHED_ORIGIN = "https://beachserve.lovable.app";

/** Id do pagamento num aviso do Mercado Pago; só vale quando é todo de dígitos (o aviso não é assinado). */
export function webhookPaymentId(query: URLSearchParams, body?: unknown): string | null {
  const b = (body ?? {}) as { type?: unknown; data?: { id?: unknown } };
  let id: unknown = null;
  if ((query.get("type") ?? b.type) === "payment") id = query.get("data.id") ?? b.data?.id;
  else if (query.get("topic") === "payment") id = query.get("id");
  const text = id == null ? "" : String(id);
  return /^\d{1,30}$/.test(text) ? text : null;
}

type MpPayment = { status?: unknown; external_reference?: unknown; currency_id?: unknown; transaction_amount?: unknown };

/** O pagamento só vale quando está aprovado, é desta cobrança e tem exatamente o valor cobrado, em reais. */
export function isApprovedFor(payment: MpPayment | null | undefined, charge: { id: string; amount_cents: number }): boolean {
  return !!payment && payment.status === "approved" && payment.external_reference === charge.id &&
    payment.currency_id === "BRL" && Math.round(Number(payment.transaction_amount) * 100) === charge.amount_cents;
}

/** Endereço para onde o cliente volta: o do navegador só quando é exatamente um endereço do sistema. */
export function backOrigin(origin: string | null | undefined, allowedHosts: string[], fallback = PUBLISHED_ORIGIN): string {
  try {
    const url = new URL(origin ?? "");
    if (url.protocol === "https:" && !url.host.includes("--") && allowedHosts.includes(url.host)) return url.origin;
  } catch { /* origem ausente ou inválida */ }
  return fallback;
}

/** Conta de teste do Mercado Pago (não recebe dinheiro de verdade). */
export const isTestAccount = (me: { tags?: unknown } | null | undefined, token = "") =>
  token.startsWith("TEST-") || (Array.isArray(me?.tags) && (me!.tags as unknown[]).includes("test_user"));

/** Recusa do Mercado Pago em palavras que o dono entende. */
export function mpErrorMessage(status: number, body: string): string {
  if (/2034|must be real or test users|Invalid users involved/i.test(body)) {
    return "A conta Mercado Pago é de teste: só aceita pagamento de um comprador de teste. Para receber de verdade, conecte as credenciais de produção.";
  }
  if (/13253|without key enabled for QR/i.test(body)) return "A conta Mercado Pago não tem chave Pix cadastrada. Cadastre uma chave Pix no Mercado Pago para receber por Pix.";
  if (/Unauthorized use of live credentials/i.test(body)) return "As credenciais de produção ainda não foram ativadas no Mercado Pago.";
  if (/PA_UNAUTHORIZED_RESULT_FROM_POLICIES/i.test(body)) return "O Mercado Pago recusou a credencial. Confira se foi usado o Access Token (não a Public Key) e se a conta está verificada.";
  if (/payer\.email/i.test(body)) return "Informe um e-mail válido para gerar o Pix.";
  if (status === 401) return "O Mercado Pago não aceitou a credencial. Conecte a conta de novo.";
  return "O Mercado Pago recusou a cobrança.";
}
