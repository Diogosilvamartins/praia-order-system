// Mercado Pago: a conta da plataforma (mensalidades) passa pela conexão do sistema;
// a conta de cada estabelecimento usa o token dele, guardado em mercadopago_accounts.
// deno-lint-ignore-file no-explicit-any
import { backOrigin, isApprovedFor, mpErrorMessage, PUBLISHED_ORIGIN } from "./mercadopago-rules.ts";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/mercadopago";
const DIRECT_URL = "https://api.mercadopago.com";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class MpError extends Error {
  constructor(public status: number, public body: string, path: string) {
    super(`Mercado Pago ${path} failed [${status}]: ${body}`);
  }
  get friendly() { return mpErrorMessage(this.status, this.body); }
}

type Init = { method?: string; body?: unknown; idempotencyKey?: string; token?: string | null };

/** Sem `token`: conta da plataforma. Com `token`: conta do estabelecimento. */
export async function mp(path: string, init: Init = {}): Promise<any> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  let url: string;
  if (init.token) {
    url = `${DIRECT_URL}/${path}`;
    headers.Authorization = `Bearer ${init.token}`;
  } else {
    const apiKey = Deno.env.get("LOVABLE_API_KEY");
    const connectionKey = Deno.env.get("MERCADOPAGO_CONNECTION_KEY");
    if (!apiKey || !connectionKey) throw new Error("O Mercado Pago da plataforma não está configurado");
    url = `${GATEWAY_URL}/${path}`;
    headers.Authorization = `Bearer ${apiKey}`;
    headers["X-Connection-Api-Key"] = connectionKey;
  }
  if (init.idempotencyKey) headers["X-Idempotency-Key"] = init.idempotencyKey;
  const response = await fetch(url, {
    method: init.method ?? "GET", headers,
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
  if (!response.ok) {
    const text = await response.text();
    console.error(`Mercado Pago ${path} failed [${response.status}]: ${text}`);
    throw new MpError(response.status, text, path);
  }
  return response.json();
}

export const platformConfigured = () => !!Deno.env.get("MERCADOPAGO_CONNECTION_KEY") && !!Deno.env.get("LOVABLE_API_KEY");
export const oauthConfigured = () => !!Deno.env.get("MP_CLIENT_ID") && !!Deno.env.get("MP_CLIENT_SECRET");
export const oauthRedirectUri = () => `${Deno.env.get("SUPABASE_URL")}/functions/v1/mp-oauth-callback`;

/** Troca um código de autorização (ou um refresh token) pelos tokens da conta do estabelecimento. */
export async function oauthToken(grant: Record<string, string>): Promise<any> {
  const response = await fetch(`${DIRECT_URL}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ client_id: Deno.env.get("MP_CLIENT_ID"), client_secret: Deno.env.get("MP_CLIENT_SECRET"), ...grant }),
  });
  if (!response.ok) {
    const text = await response.text();
    console.error(`Mercado Pago oauth/token failed [${response.status}]: ${text}`);
    throw new MpError(response.status, text, "oauth/token");
  }
  return response.json();
}

/** Endereço do sistema para onde o Mercado Pago devolve o cliente. */
export function returnOrigin(req: Request): string {
  const extra = (Deno.env.get("APP_ALLOWED_HOSTS") ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  return backOrigin(req.headers.get("origin"), [new URL(PUBLISHED_ORIGIN).host, ...extra]);
}

/** Conta conectada do estabelecimento, com o token (renovado quando está para vencer). */
export async function getTenantAccount(admin: any, tenantId: string) {
  const { data: acc, error } = await admin.from("mercadopago_accounts").select("*").eq("tenant_id", tenantId).maybeSingle();
  if (error) throw error;
  if (!acc?.is_connected || !acc.access_token) return null;
  const expires = acc.token_expires_at ? new Date(acc.token_expires_at).getTime() : null;
  if (acc.connected_via === "oauth" && acc.refresh_token && expires && expires - Date.now() < 7 * 86400_000 && oauthConfigured()) {
    try {
      const t = await oauthToken({ grant_type: "refresh_token", refresh_token: acc.refresh_token });
      const update = {
        access_token: t.access_token, refresh_token: t.refresh_token ?? acc.refresh_token,
        public_key: t.public_key ?? acc.public_key,
        token_expires_at: new Date(Date.now() + Number(t.expires_in ?? 0) * 1000).toISOString(),
      };
      await admin.from("mercadopago_accounts").update(update).eq("tenant_id", tenantId);
      return { ...acc, ...update };
    } catch (e) {
      console.error("mercadopago token refresh failed:", (e as Error).message);
    }
  }
  return acc;
}

type Scope = { scope: "order" | "subscription"; token?: string | null; tenantId?: string | null };

/**
 * Busca o pagamento no Mercado Pago e marca a cobrança como paga uma única vez.
 * `fresh` = acabou de ser marcada; `known: false` = pagamento que não é deste sistema.
 */
export async function confirmPayment(admin: any, paymentId: string, s: Scope) {
  let payment: any;
  try {
    payment = await mp(`v1/payments/${paymentId}`, { token: s.token });
  } catch (e) {
    if (e instanceof MpError && e.status === 404) return { known: false, row: null, paid: false, fresh: false };
    throw e;
  }
  const ref = payment?.external_reference;
  if (typeof ref !== "string" || !UUID.test(ref)) return { known: false, row: null, paid: false, fresh: false };
  const { data: row, error } = await admin.from("mercadopago_payments").select("*").eq("id", ref).maybeSingle();
  if (error) throw error;
  if (!row || row.scope !== s.scope || (s.tenantId && row.tenant_id !== s.tenantId)) return { known: false, row: null, paid: false, fresh: false };

  if (payment.status === "refunded" || payment.status === "charged_back") {
    if (row.status === "paid" && row.mp_payment_id === String(payment.id)) {
      const { error: e } = await admin.from("mercadopago_payments").update({ status: "refunded" }).eq("id", row.id).eq("status", "paid");
      if (e) throw e;
      return { known: true, row: { ...row, status: "refunded" }, paid: false, fresh: false, refunded: true };
    }
    return { known: true, row, paid: false, fresh: false };
  }
  if (row.status === "paid") return { known: true, row, paid: true, fresh: false };
  if (row.status !== "pending" || !isApprovedFor(payment, row)) return { known: true, row, paid: false, fresh: false };

  const { data: claimed, error: claimError } = await admin.from("mercadopago_payments")
    .update({ status: "paid", paid_at: new Date().toISOString(), mp_payment_id: String(payment.id) })
    .eq("id", row.id).eq("status", "pending").select("*").maybeSingle();
  if (claimError) throw claimError;
  return { known: true, row: claimed ?? { ...row, status: "paid" }, paid: true, fresh: !!claimed };
}

/** Desfaz a marcação quando o que vem depois do pagamento falha, para o aviso tentar de novo. */
export async function unclaim(admin: any, id: string) {
  await admin.from("mercadopago_payments").update({ status: "pending", paid_at: null, mp_payment_id: null }).eq("id", id);
}

/** Procura um pagamento aprovado desta cobrança (quando o aviso se perde ou o cliente só olha a tela). */
export async function confirmByReference(admin: any, chargeId: string, s: Scope) {
  const found = await mp(`v1/payments/search?external_reference=${chargeId}&sort=date_created&criteria=desc`, { token: s.token });
  const approved = (found?.results ?? []).find((p: any) => p.status === "approved");
  if (!approved || !/^\d+$/.test(String(approved.id))) return { known: true, row: null, paid: false, fresh: false };
  return confirmPayment(admin, String(approved.id), s);
}

type Charge = { id: string; amount_cents: number };

/** Pix na tela: devolve o código copia e cola e a imagem do QR Code. */
export async function createPix(charge: Charge, o: { token?: string | null; description: string; payerEmail: string; notificationUrl: string }) {
  const payment = await mp("v1/payments", {
    method: "POST", token: o.token, idempotencyKey: `pix-${charge.id}-1`,
    body: {
      transaction_amount: charge.amount_cents / 100,
      payment_method_id: "pix",
      description: o.description,
      external_reference: charge.id,
      notification_url: o.notificationUrl,
      payer: { email: o.payerEmail },
    },
  });
  const data = payment?.point_of_interaction?.transaction_data;
  if (!data?.qr_code) throw new Error("O Mercado Pago não devolveu o código Pix");
  return { qr_code: data.qr_code as string, qr_code_base64: (data.qr_code_base64 ?? null) as string | null };
}

/** Cartão na página do Mercado Pago (Checkout Pro): devolve o endereço para onde mandar o cliente. */
export async function createCardCheckout(charge: Charge, o: { token?: string | null; title: string; notificationUrl: string; returnUrl: string }) {
  const sep = o.returnUrl.includes("?") ? "&" : "?";
  const back = `${o.returnUrl}${sep}mp_ref=${charge.id}`;
  const pref = await mp("checkout/preferences", {
    method: "POST", token: o.token, idempotencyKey: `pref-${charge.id}-1`,
    body: {
      items: [{ title: o.title, quantity: 1, unit_price: charge.amount_cents / 100, currency_id: "BRL" }],
      external_reference: charge.id,
      notification_url: o.notificationUrl,
      back_urls: { success: back, pending: back, failure: back },
      auto_return: "approved",
      payment_methods: { excluded_payment_types: [{ id: "ticket" }, { id: "bank_transfer" }] },
    },
  });
  if (!pref?.init_point) throw new Error("O Mercado Pago não devolveu a página de pagamento");
  return pref.init_point as string;
}

export const functionUrl = (fn: string, query = "") => `${Deno.env.get("SUPABASE_URL")}/functions/v1/${fn}${query}`;
