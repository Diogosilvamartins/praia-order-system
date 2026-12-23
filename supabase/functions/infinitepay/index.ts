// Pix (InfinitePay) da conta da mesa e do pedido do cardápio. O dinheiro cai na conta do restaurante.
// deno-lint-ignore-file no-explicit-any
import { getPaymentConfig, resolveTenantId } from "../_shared/payments.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import { getSetting } from "../_shared/tenant.ts";
import { claimPaid, cleanHandle, createPixLinkWithNsu, unclaim, webhookUrl } from "../_shared/infinitepay.ts";

const Confirm = z.object({
  action: z.literal("confirm"),
  order_nsu: z.string().uuid(),
  transaction_nsu: z.string().max(200).optional().nullable(),
  slug: z.string().max(200).optional().nullable(),
});
const Pedido = z.object({
  action: z.literal("checkout"),
  // "pdv": venda do caixa; o pedido é gravado pela tela do caixa quando o Pix é confirmado.
  kind: z.enum(["pedido", "pdv"]),
  items: z.array(z.object({ id: z.string().uuid(), quantity: z.number().int().min(1).max(99) })).min(1).max(100),
  tableName: z.string().max(100).optional(),
  orderType: z.enum(["mesa", "delivery", "retirada", "balcao"]).catch("mesa"),
  tenantId: z.string().uuid().optional(),
});
const Mesa = z.object({
  action: z.literal("checkout"),
  kind: z.literal("mesa"),
  orderIds: z.array(z.string().uuid()).min(1).max(50),
});
const Body = z.union([Confirm, Pedido, Mesa]);

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const cents = (v: unknown) => Math.round(Number(v) * 100);

async function settle(admin: any, row: any) {
  const pm = row.capture_method === "pix" ? "pix" : "online";
  if (row.kind === "mesa") {
    const { error } = await admin.from("orders").update({ payment_method: pm }).in("id", row.payload.orderIds);
    if (error) throw error;
    return null;
  }
  if (row.kind === "pdv") return null;
  const items = row.payload.items as { menu_item_id: string; quantity: number; unit_price: number }[];
  const total = items.reduce((s, i) => s + i.unit_price * i.quantity, 0);
  const { data: order, error } = await admin.from("orders")
    .insert({ table_name: row.payload.tableName || "Online", total, status: "novo", payment_method: pm, ...(row.payload.tenantId ? { tenant_id: row.payload.tenantId } : {}) })
    .select().single();
  if (error) throw error;
  const { error: itemsError } = await admin.from("order_items").insert(items.map((i) => ({ ...i, order_id: order.id })));
  if (itemsError) throw itemsError;
  await admin.from("infinitepay_payments").update({ order_id: order.id }).eq("order_nsu", row.order_nsu);
  return order.id as string;
}

async function confirm(admin: any, p: { order_nsu: string; transaction_nsu?: string | null; slug?: string | null }) {
  const { row, paid, fresh } = await claimPaid(admin, p);
  if (!row || row.kind === "mensalidade") return { found: false, paid: false };
  if (!paid) return { found: true, paid: false };
  let orderId: string | null = row.order_id ?? null;
  if (fresh) {
    try { orderId = await settle(admin, row); } catch (e) { await unclaim(admin, row.order_nsu); throw e; }
  }
  let orderNumber: number | null = null;
  if (orderId) {
    const { data } = await admin.from("orders").select("order_number").eq("id", orderId).maybeSingle();
    orderNumber = data?.order_number ?? null;
  }
  return { found: true, paid: true, kind: row.kind, order_id: orderId, order_number: orderNumber };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  try {
    const raw = await req.json().catch(() => ({}));

    // Aviso do InfinitePay (sem assinatura): só vale depois de conferido no payment_check.
    if (new URL(req.url).searchParams.get("webhook")) {
      const nsu = z.string().uuid().safeParse(raw?.order_nsu);
      if (!nsu.success) return json({ error: "order_nsu inválido" }, 400);
      await confirm(admin, { order_nsu: nsu.data, transaction_nsu: raw.transaction_nsu, slug: raw.invoice_slug });
      return json({ received: true });
    }

    const parsed = Body.safeParse(raw);
    if (!parsed.success) return json({ error: "Dados inválidos para o pagamento" }, 400);
    const body = parsed.data;

    if (body.action === "confirm") return json(await confirm(admin, body));

    const origin = req.headers.get("origin");
    if (!origin) return json({ error: "Origem do pedido não informada" }, 400);
    // O Pix cai na conta do estabelecimento dono dos pedidos
    let tenantId: string | null = body.kind === "mesa" ? null : body.tenantId ?? null;
    if (body.kind === "mesa") {
      const { data: owner } = await admin.from("orders").select("tenant_id").in("id", body.orderIds).limit(1).maybeSingle();
      tenantId = owner?.tenant_id ?? null;
    }
    tenantId = await resolveTenantId(admin, tenantId);
    // A conta do Pix é a do próprio estabelecimento, nunca uma conta geral
    const pay = tenantId ? await getPaymentConfig(admin, tenantId) : null;
    const handle = pay?.acceptsPix ? cleanHandle(pay.infinitepayHandle) : "";
    if (!handle) return json({ error: "O Pix ainda não foi configurado neste restaurante" }, 400);

    let items: { quantity: number; price: number; description: string }[];
    let payload: unknown;
    if (body.kind === "mesa") {
      // O valor vem dos pedidos gravados, não da tela.
      const { data: rows, error } = await admin.from("order_items")
        .select("quantity, unit_price, menu_items(name), orders!inner(id, status)")
        .in("order_id", body.orderIds).neq("orders.status", "cancelado")
        .eq("tenant_id", tenantId ?? "00000000-0000-0000-0000-000000000000");
      if (error) throw error;
      items = (rows ?? []).map((r: any) => ({ quantity: r.quantity, price: cents(r.unit_price), description: r.menu_items?.name ?? "Item" }));
      // Conta da mesa: soma a taxa de serviço do estabelecimento
      const { data: tenantRow } = await admin.from("tenants").select("service_fee_percent").eq("id", tenantId).maybeSingle();
      const consumedCents = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
      const serviceCents = Math.round(consumedCents * Number(tenantRow?.service_fee_percent ?? 0) / 100);
      if (serviceCents > 0) items.push({ quantity: 1, price: serviceCents, description: "Taxa de serviço" });
      payload = { orderIds: body.orderIds };
    } else {
      const ids = [...new Set(body.items.map((i) => i.id))];
      const { data: menu, error } = await admin.from("menu_items").select("id, name, price, available").in("id", ids)
        // Só itens do próprio estabelecimento entram na cobrança e no pedido
        .eq("tenant_id", tenantId ?? "00000000-0000-0000-0000-000000000000");
      if (error) throw error;
      const byId = new Map((menu ?? []).map((m: any) => [m.id, m]));
      if (body.items.some((i) => !byId.get(i.id)?.available)) return json({ error: "Um dos itens não está mais disponível" }, 400);
      items = body.items.map((i) => ({ quantity: i.quantity, price: cents(byId.get(i.id).price), description: byId.get(i.id).name }));
      payload = {
        tableName: body.tableName,
        tenantId,
        items: body.items.map((i) => ({ menu_item_id: i.id, quantity: i.quantity, unit_price: Number(byId.get(i.id).price) })),
      };
      // Pedido novo do cardápio público: respeita aberto/fechado e o pedido mínimo
      if (body.kind === "pedido") {
        const itemsTotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0) / 100;
        const { data: block } = await admin.rpc("public_order_block", { _tenant_id: tenantId, _total: itemsTotal });
        if (block === "trial_expired") return json({ error: "Este estabelecimento não está recebendo novos pedidos no momento." }, 400);
        if (block === "tenant_closed") return json({ error: "Estabelecimento fechado. Não é possível enviar pedidos agora." }, 400);
        if (block) return json({ error: "O pedido ainda não atingiu o valor mínimo." }, 400);
      }
      if (body.orderType === "delivery") {
        const feeCents = cents((await getSetting(admin, "delivery_fee", tenantId)) ?? 0);
        if (feeCents > 0) items.push({ quantity: 1, price: feeCents, description: "Taxa de entrega" });
      }
    }
    if (!items.length) return json({ error: "Não há itens para cobrar" }, 400);

    const link = await createPixLinkWithNsu(admin, {
      kind: body.kind, handle, items, payload, tenantId,
      redirectUrl: `${origin}/pagamento-sucesso`,
      webhookUrl: webhookUrl("infinitepay"),
    });
    return json(link);
  } catch (error) {
    console.error("infinitepay error:", error);
    return json({ error: (error as Error).message }, 400);
  }
});
