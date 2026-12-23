// Pix pelo InfinitePay (Checkout Integrado): cria o link e confirma o pagamento.
// O webhook do InfinitePay não é assinado, então nada é liberado sem o payment_check dizer paid: true.
// deno-lint-ignore-file no-explicit-any
const API = "https://api.checkout.infinitepay.io";

export const cleanHandle = (h: string | null | undefined) => (h ?? "").trim().replace(/^\$/, "");

export interface PixItem { quantity: number; price: number; description: string }

interface PixLinkOpts {
  kind: string; handle: string; items: PixItem[]; payload?: unknown; redirectUrl: string; webhookUrl: string;
  /** Estabelecimento dono da cobrança. */
  tenantId?: string | null;
}

export const createPixLink = async (admin: any, opts: PixLinkOpts) => (await createPixLinkWithNsu(admin, opts)).url;

/** Igual a createPixLink, devolvendo também o order_nsu para acompanhar o pagamento. */
export async function createPixLinkWithNsu(admin: any, opts: PixLinkOpts): Promise<{ url: string; order_nsu: string }> {
  const amount = opts.items.reduce((s, i) => s + i.price * i.quantity, 0);
  if (amount <= 0) throw new Error("Valor inválido para o Pix");
  const { data: row, error } = await admin.from("infinitepay_payments")
    .insert({ kind: opts.kind, handle: opts.handle, amount_cents: amount, payload: opts.payload ?? {}, ...(opts.tenantId ? { tenant_id: opts.tenantId } : {}) })
    .select("order_nsu").single();
  if (error) throw error;

  const res = await fetch(`${API}/links`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      handle: opts.handle,
      order_nsu: row.order_nsu,
      items: opts.items,
      redirect_url: opts.redirectUrl,
      webhook: { url: opts.webhookUrl, events: ["paid"] },
    }),
  });
  const text = await res.text();
  let body: any = null;
  try { body = JSON.parse(text); } catch { /* resposta não é JSON */ }
  const url = body?.url ?? body?.checkout_url ?? body?.link;
  if (!res.ok || !url) {
    console.error(`InfinitePay link failed [${res.status}]: ${text}`);
    if (body?.error === "external_checkout_not_enabled") {
      throw new Error("O Checkout Integrado não está ativado na conta InfinitePay. Ative em Vendas → Checkout → Configurações no aplicativo InfinitePay.");
    }
    throw new Error("O InfinitePay recusou o Pix: " + (body?.message ?? body?.error ?? text.slice(0, 200)));
  }
  return { url, order_nsu: row.order_nsu };
}

/** Confere no InfinitePay se o link foi pago e marca como pago uma única vez. `fresh` = acabou de ser marcado. */
export async function claimPaid(admin: any, p: { order_nsu: string; transaction_nsu?: string | null; slug?: string | null }) {
  const { data: row } = await admin.from("infinitepay_payments").select("*").eq("order_nsu", p.order_nsu).maybeSingle();
  if (!row) return { row: null, paid: false, fresh: false };
  if (row.status === "paid") return { row, paid: true, fresh: false };

  const res = await fetch(`${API}/payment_check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      handle: row.handle,
      order_nsu: row.order_nsu,
      ...(p.transaction_nsu ? { transaction_nsu: p.transaction_nsu } : {}),
      ...(p.slug ? { slug: p.slug } : {}),
    }),
  });
  const check: any = await res.json().catch(() => null);
  if (!res.ok || !check?.paid || Number(check.amount) !== row.amount_cents) return { row, paid: false, fresh: false };

  const { data: claimed } = await admin.from("infinitepay_payments")
    .update({
      status: "paid", paid_at: new Date().toISOString(),
      transaction_nsu: p.transaction_nsu ?? null, slug: p.slug ?? null, capture_method: check.capture_method ?? null,
    })
    .eq("order_nsu", row.order_nsu).eq("status", "pending").select("*").maybeSingle();
  return { row: claimed ?? { ...row, status: "paid" }, paid: true, fresh: !!claimed };
}

/** Desfaz a marcação quando o que vem depois do pagamento falha, para o webhook tentar de novo. */
export async function unclaim(admin: any, orderNsu: string) {
  await admin.from("infinitepay_payments").update({ status: "pending", paid_at: null }).eq("order_nsu", orderNsu);
}

export const webhookUrl = (fn: string) => `${Deno.env.get("SUPABASE_URL")}/functions/v1/${fn}?webhook=1`;
