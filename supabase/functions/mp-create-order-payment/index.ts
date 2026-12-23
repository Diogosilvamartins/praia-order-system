// Pix e cartão dos pedidos pelo Mercado Pago, direto na conta do estabelecimento.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import { getSetting } from "../_shared/tenant.ts";
import { confirmByReference, confirmPayment, createPix, functionUrl, getTenantAccount, MpError, unclaim } from "../_shared/mercadopago.ts";
import { CardSchema, payCard } from "../_shared/mercadopago-card.ts";
import { resolvePayerEmail } from "../_shared/mercadopago-rules.ts";
import { settleOrderCharge } from "../_shared/mercadopago-orders.ts";

const Status = z.object({ action: z.literal("status"), id: z.string().uuid() });
const PayCard = z.object({ action: z.literal("pay_card"), id: z.string().uuid(), card: CardSchema });
const base = {
  action: z.literal("create"), method: z.enum(["pix", "card"]),
  // Cliente paga como convidado: nome e telefone; o e-mail é opcional (só para o recibo)
  payerEmail: z.string().trim().email().max(200).optional(),
  payerName: z.string().trim().max(120).optional(),
  payerPhone: z.string().trim().max(30).optional(),
};
const Mesa = z.object({ ...base, kind: z.literal("mesa"), orderIds: z.array(z.string().uuid()).min(1).max(50) });
const GuestShare = z.object({ ...base, kind: z.literal("guest_share"), tableId: z.string().uuid(), guestToken: z.string().uuid() });
const Pedido = z.object({
  ...base, kind: z.literal("pedido"),
  tenantId: z.string().uuid(),
  items: z.array(z.object({ id: z.string().uuid(), quantity: z.number().int().min(1).max(99), notes: z.string().trim().max(300).nullable().optional() })).min(1).max(100),
  tableName: z.string().max(100).optional(),
  orderType: z.enum(["mesa", "delivery", "retirada", "balcao"]).catch("mesa"),
});
// Venda do caixa: só a equipe gera; a tela do caixa registra a venda quando o pagamento é confirmado
const Pdv = z.object({
  ...base, kind: z.literal("pdv"),
  tenantId: z.string().uuid(),
  items: z.array(z.object({ id: z.string().uuid(), quantity: z.number().int().min(1).max(99) })).min(1).max(100),
  orderId: z.string().uuid().optional(),
});
const Body = z.union([Status, PayCard, GuestShare, Mesa, Pedido, Pdv]);

/** E-mail de quem está logado, quando faz parte da equipe do estabelecimento. */
async function staffEmail(admin: any, req: Request, tenantId: string): Promise<string | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await admin.auth.getUser(token);
  const user = data?.user;
  if (!user?.email) return null;
  const { data: member } = await admin.from("tenant_members").select("id").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  return member ? user.email : null;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const cents = (v: unknown) => Math.round(Number(v) * 100);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: "Dados inválidos para o pagamento", fields: parsed.error.flatten().fieldErrors }, 400);
    const body = parsed.data;

    if (body.action === "status") {
      const { data: row } = await admin.from("mercadopago_payments").select("*").eq("id", body.id).eq("scope", "order").maybeSingle();
      if (!row) return json({ found: false, paid: false });
      let current = row;
      if (row.status === "pending") {
        const account = await getTenantAccount(admin, row.tenant_id);
        if (account) {
          const r = await confirmByReference(admin, row.id, { scope: "order", token: account.access_token, tenantId: row.tenant_id });
          if (r.paid && r.row) {
            current = r.row;
            if (r.fresh) {
              try { current = { ...current, order_id: await settleOrderCharge(admin, r.row) }; } catch (e) { await unclaim(admin, row.id); throw e; }
            }
          }
        }
      }
      if (current.status !== "paid") return json({ found: true, paid: false });
      // Lê de novo: o aviso do Mercado Pago pode ter gravado o pedido ao mesmo tempo
      const { data: saved } = await admin.from("mercadopago_payments").select("order_id").eq("id", row.id).maybeSingle();
      const orderId = current.order_id ?? saved?.order_id ?? null;
      let orderNumber: number | null = null;
      if (orderId) {
        const { data } = await admin.from("orders").select("order_number").eq("id", orderId).maybeSingle();
        orderNumber = data?.order_number ?? null;
      }
      return json({ found: true, paid: true, kind: current.kind, order_id: orderId, order_number: orderNumber });
    }

    const chargeLabel = (kind: string, name: string) => `${kind === "mesa" ? "Conta" : kind === "pdv" ? "Venda" : "Pedido"} - ${name}`;

    // Cartão dentro do sistema: recebe o token gerado no navegador e envia o pagamento ao Mercado Pago
    if (body.action === "pay_card") {
      const { data: row } = await admin.from("mercadopago_payments").select("*").eq("id", body.id).eq("scope", "order").maybeSingle();
      if (!row) return json({ error: "Cobrança não encontrada" }, 404);
      if (row.status === "paid") return json({ paid: true });
      const account = await getTenantAccount(admin, row.tenant_id);
      if (!account?.online_enabled) return json({ error: "O pagamento online pelo Mercado Pago não está ligado neste estabelecimento" }, 400);
      const { data: t } = await admin.from("tenants").select("name").eq("id", row.tenant_id).maybeSingle();
      try {
        const result = await payCard(admin, row, body.card, {
          token: account.access_token, description: chargeLabel(row.kind, t?.name ?? ""),
          notificationUrl: functionUrl("mp-webhook", `?tenant=${row.tenant_id}`),
          payerEmail: resolvePayerEmail({ email: row.payload?.payer_email, id: row.id }), payerName: row.payload?.payer_name,
        });
        if (result.status !== "approved" || !result.paymentId) return json({ paid: false, status: result.status, message: result.message });
        const r = await confirmPayment(admin, result.paymentId, { scope: "order", token: account.access_token, tenantId: row.tenant_id });
        if (r.fresh && r.row) {
          try { await settleOrderCharge(admin, r.row); } catch (e) { await unclaim(admin, row.id); throw e; }
        }
        return json({ paid: r.paid, status: result.status, message: r.paid ? result.message : "O pagamento ainda não foi confirmado." });
      } catch (e) {
        if (e instanceof MpError) return json({ error: e.friendly, status: e.status, details: e.body }, 400);
        throw e;
      }
    }

    // O dinheiro cai na conta do estabelecimento dono dos pedidos
    let reserved: any = null;
    if (body.kind === "guest_share") {
      const { data: table } = await admin.from("tables").select("tenant_id").eq("id", body.tableId).maybeSingle();
      const account = table ? await getTenantAccount(admin, table.tenant_id) : null;
      if (!account?.online_enabled || (body.method === "card" && !account.public_key)) return json({ error: "O estabelecimento precisa configurar o Mercado Pago para este pagamento." }, 400);
      const { data, error } = await admin.rpc("reserve_guest_payment", { _table_id: body.tableId, _token: body.guestToken, _method: body.method });
      if (error) return json({ error: error.message.includes("share_already_paid") ? "Sua parte já está paga." : error.message.includes("payment_in_progress") ? "Já existe um pagamento em andamento. Conclua-o antes de trocar o meio de pagamento." : "Não foi possível reservar sua parte. Atualize a conta e confira os itens." }, 400);
      reserved = data;
    }
    let tenantId: string | null = body.kind === "guest_share" ? reserved.tenant_id : body.kind === "mesa" ? null : body.tenantId;
    if (body.kind === "mesa") {
      const { data: owner } = await admin.from("orders").select("tenant_id").in("id", body.orderIds).limit(1).maybeSingle();
      tenantId = owner?.tenant_id ?? null;
    }
    if (!tenantId) return json({ error: "Estabelecimento não encontrado" }, 400);
    // Garçom e caixa não pedem dados ao cliente: o Pix sai com o e-mail de quem está atendendo
    const staff = await staffEmail(admin, req, tenantId);
    if (body.kind === "pdv" && !staff) return json({ error: "Só a equipe do estabelecimento pode cobrar pelo caixa" }, 403);
    const { data: tenant } = await admin.from("tenants").select("name, service_fee_percent").eq("id", tenantId).maybeSingle();
    const account = await getTenantAccount(admin, tenantId);
    if (!tenant || !account?.online_enabled) return json({ error: "O pagamento online pelo Mercado Pago não está ligado neste estabelecimento" }, 400);
    if (body.method === "card" && !account.public_key) return json({ error: "Falta a Public Key do Mercado Pago deste estabelecimento. O dono precisa informá-la em Meios de Pagamento para receber com cartão." }, 400);

    // O valor vem do banco, nunca da tela
    let amount = 0;
    let payload: Record<string, unknown>;
    if (body.kind === "guest_share") {
      amount = reserved.amount_cents;
      payload = reserved.payload;
    } else if (body.kind === "mesa") {
      const { data: sharing } = await admin.from("mercadopago_payments").select("id,payload").eq("tenant_id", tenantId).eq("scope", "order").in("status", ["pending", "paid"]).not("payload->>guestId", "is", null);
      if ((sharing ?? []).some((p: any) => p.payload?.orderIds?.some((id: string) => body.orderIds.includes(id)))) return json({ error: "Esta mesa tem pagamentos individuais. Confira as partes por nome; não cobre novamente a mesa inteira." }, 400);
      const { data: rows, error } = await admin.from("order_items")
        .select("quantity, unit_price, orders!inner(id, status)")
        .in("order_id", body.orderIds).neq("orders.status", "cancelado").eq("tenant_id", tenantId);
      if (error) throw error;
      const consumed = (rows ?? []).reduce((sum: number, r: any) => sum + cents(r.unit_price) * r.quantity, 0);
      // Conta da mesa: soma a taxa de serviço do estabelecimento
      amount = consumed + Math.round(consumed * Number(tenant.service_fee_percent ?? 0) / 100);
      payload = { orderIds: body.orderIds };
    } else {
      const ids = [...new Set(body.items.map((i) => i.id))];
      const { data: menu, error } = await admin.from("menu_items").select("id, price, available").in("id", ids).eq("tenant_id", tenantId);
      if (error) throw error;
      const byId = new Map((menu ?? []).map((m: any) => [m.id, m]));
      if (body.items.some((i) => !byId.get(i.id)?.available)) return json({ error: "Um dos itens não está mais disponível" }, 400);
      amount = body.items.reduce((sum, i) => sum + cents(byId.get(i.id).price) * i.quantity, 0);
      if (body.kind === "pdv") {
        // Venda ainda não registrada: não cobra o que o caixa não vai conseguir lançar
        if (!body.orderId) {
          const { data: expired } = await admin.rpc("tenant_trial_expired", { _tenant_id: tenantId });
          if (expired) return json({ error: "O período grátis terminou. Escolha um plano para voltar a registrar vendas." }, 400);
        }
        payload = body.orderId ? { orderIds: [body.orderId] } : {};
      } else {
        // Pedido novo do cardápio público: respeita aberto/fechado e o pedido mínimo
        const { data: block } = await admin.rpc("public_order_block", { _tenant_id: tenantId, _total: amount / 100 });
        if (block === "trial_expired") return json({ error: "Este estabelecimento não está recebendo novos pedidos no momento." }, 400);
        if (block === "tenant_closed") return json({ error: "Estabelecimento fechado. Não é possível enviar pedidos agora." }, 400);
        if (block) return json({ error: "O pedido ainda não atingiu o valor mínimo." }, 400);
        if (body.orderType === "delivery") amount += Math.max(0, cents((await getSetting(admin, "delivery_fee", tenantId)) ?? 0));
        payload = {
          tableName: body.tableName || "Online",
          items: body.items.map((i) => ({ menu_item_id: i.id, quantity: i.quantity, notes: i.notes ?? null })),
        };
      }
    }
    if (amount <= 0) return json({ error: "Não há itens para cobrar" }, 400);

    const { data: inserted, error: chargeError } = reserved ? { data: reserved, error: null } : await admin.from("mercadopago_payments")
      .insert({ tenant_id: tenantId, scope: "order", kind: body.kind, method: body.method, amount_cents: amount, payload })
      .select("id, amount_cents").single();
    if (chargeError) throw chargeError;
    const charge = inserted;

    const notificationUrl = functionUrl("mp-webhook", `?tenant=${tenantId}`);
    // Sem e-mail do cliente: vale o de quem atende ou um e-mail técnico, para ninguém precisar de cadastro
    const payerEmail = resolvePayerEmail({ email: body.payerEmail, staffEmail: staff, phone: body.payerPhone, id: charge.id });
    try {
      if (body.method === "pix") {
        const pix = await createPix(charge, { token: account.access_token, description: chargeLabel(body.kind, tenant.name), payerEmail, notificationUrl });
        return json({ id: charge.id, method: "pix", amount_cents: charge.amount_cents, ...pix });
      }
      // Cartão: a tela mostra o formulário do Mercado Pago e devolve o token em "pay_card"
      const { error: saveError } = await admin.from("mercadopago_payments")
        .update({ payload: { ...payload, payer_email: payerEmail, payer_name: body.payerName ?? null } }).eq("id", charge.id);
      if (saveError) throw saveError;
      return json({ id: charge.id, method: "card", amount_cents: charge.amount_cents, public_key: account.public_key, payer_email: payerEmail });
    } catch (e) {
      // Uma falha ou demora não prova que o provedor deixou de criar o Pix.
      // Mantém a reserva individual: repetir usa a mesma chave de idempotência.
      if (!reserved) await admin.from("mercadopago_payments").delete().eq("id", charge.id).eq("status", "pending");
      if (e instanceof MpError) return json({ error: e.friendly, status: e.status, details: e.body }, 400);
      throw e;
    }
  } catch (error) {
    console.error("mp-create-order-payment error:", error);
    return json({ error: (error as Error).message }, 500);
  }
});
