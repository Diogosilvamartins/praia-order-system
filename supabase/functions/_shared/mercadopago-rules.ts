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
  if (/payer\.email/i.test(body)) return "O Mercado Pago não aceitou o e-mail informado. Confira o e-mail e tente de novo.";
  if (/card_token|token/i.test(body) && status === 400) return "Os dados do cartão expiraram. Preencha o cartão de novo.";
  if (status === 401) return "O Mercado Pago não aceitou a credencial. Conecte a conta de novo.";
  return "O Mercado Pago recusou a cobrança.";
}

/** Domínio do e-mail técnico usado quando o cliente não informa o dele. */
export const GUEST_EMAIL_DOMAIN = "pedido.beachserve.lovable.app";

/** E-mail técnico do cliente que pagou sem informar e-mail: pelo telefone ou, sem ele, pelo código da cobrança. */
export function technicalPayerEmail(phone: string | null | undefined, id: string): string {
  const digits = (phone ?? "").replace(/\D/g, "").slice(0, 15);
  const local = digits.length >= 8 ? digits : id.replace(/[^a-z0-9]/gi, "").slice(0, 16).toLowerCase();
  return `cliente.${local}@${GUEST_EMAIL_DOMAIN}`;
}

/** E-mail enviado ao Mercado Pago: o do cliente, senão o de quem atende, senão o técnico. */
export function resolvePayerEmail(o: { email?: string | null; staffEmail?: string | null; phone?: string | null; id: string }): string {
  const email = (o.email ?? "").trim();
  return email || (o.staffEmail ?? "").trim() || technicalPayerEmail(o.phone, o.id);
}

/** Resposta do Mercado Pago ao cartão em palavras que o cliente entende. */
export function cardStatusMessage(status: string, detail: string): string {
  if (status === "approved") return "Pagamento aprovado!";
  if (status === "in_process" || status === "pending") return "O pagamento está em análise pelo Mercado Pago. Avisamos assim que for confirmado; não pague de novo.";
  if (/insufficient_amount/.test(detail)) return "Cartão sem limite suficiente. Tente outro cartão.";
  if (/bad_filled_security_code/.test(detail)) return "Código de segurança incorreto. Confira e tente de novo.";
  if (/bad_filled_date/.test(detail)) return "Data de validade incorreta. Confira e tente de novo.";
  if (/bad_filled/.test(detail)) return "Dados do cartão incorretos. Confira e tente de novo.";
  if (/call_for_authorize/.test(detail)) return "O banco pediu autorização para esta compra. Ligue para o banco ou use outro cartão.";
  if (/card_disabled/.test(detail)) return "Cartão desabilitado. Ligue para o banco ou use outro cartão.";
  if (/duplicated_payment/.test(detail)) return "Este pagamento já foi feito com este cartão.";
  if (/max_attempts/.test(detail)) return "Limite de tentativas atingido. Use outro cartão.";
  if (/high_risk|blacklist/.test(detail)) return "O Mercado Pago recusou este cartão por segurança. Use outro cartão ou pague com Pix.";
  return "Pagamento recusado. Tente outro cartão ou pague com Pix.";
}
