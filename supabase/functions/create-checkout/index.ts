// Cartão (Stripe) legado, sem tela. O valor cobrado sai sempre do banco, nunca do que a tela envia.
// deno-lint-ignore-file no-explicit-any
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import { getPaymentConfig, resolveTenantId } from "../_shared/payments.ts";

const text = (max: number) => z.string().max(max).optional().nullable();
const Body = z.object({
  items: z.array(z.object({ id: z.string().uuid(), quantity: z.number().int().min(1).max(99) })).max(100).optional(),
  orderId: z.string().uuid().optional().nullable(),
  tenantId: z.string().uuid().optional().nullable(),
  customerName: text(100),
  customerPhone: text(30),
  tableName: text(100),
  orderType: z.enum(["mesa", "delivery", "retirada", "balcao"]).catch("mesa"),
  deliveryAddress: text(300),
  deliveryNeighborhood: text(120),
  deliveryReference: text(300),
  menuPath: text(100),
  tableBill: z.boolean().optional(),
});

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Line = { menu_item_id: string; name: string; quantity: number; unit_price: number };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: "Dados inválidos para o pagamento", fields: parsed.error.flatten().fieldErrors }, 400);
    const body = parsed.data;

    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

    let payTenantId: string | null = null;
    let lines: Line[] = [];

    if (body.orderId) {
      // Pedido já gravado: só a equipe do estabelecimento dono do pedido pode cobrar por ele
      const authorization = req.headers.get("Authorization") ?? "";
      if (!authorization.startsWith("Bearer ")) return json({ error: "Faça login para cobrar este pedido" }, 401);
      const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "", {
        global: { headers: { Authorization: authorization } },
      });
      const { data: auth } = await asUser.auth.getUser(authorization.slice(7));
      if (!auth?.user) return json({ error: "Faça login para cobrar este pedido" }, 401);
      // A leitura passa pelas regras de acesso: só volta se o pedido for de um estabelecimento da pessoa
      const { data: order } = await asUser.from("orders").select("id, tenant_id, status").eq("id", body.orderId).maybeSingle();
      if (!order || order.status === "cancelado") return json({ error: "Pedido não encontrado" }, 404);
      payTenantId = order.tenant_id;
      const { data: rows, error } = await admin.from("order_items")
        .select("menu_item_id, quantity, unit_price, menu_items(name)")
        .eq("order_id", order.id).eq("tenant_id", order.tenant_id);
      if (error) throw error;
      lines = (rows ?? []).map((r: any) => ({
        menu_item_id: r.menu_item_id, name: r.menu_items?.name ?? "Item", quantity: r.quantity, unit_price: Number(r.unit_price),
      }));
    } else {
      payTenantId = await resolveTenantId(admin, body.tenantId);
    }

    // O cartão cai na conta Stripe do estabelecimento do pedido, nunca numa chave geral
    const pay = payTenantId ? await getPaymentConfig(admin, payTenantId) : null;
    if (!pay?.acceptsCard || !pay.stripeSecretKey) return json({ error: "O pagamento com cartão não está ativo neste estabelecimento" }, 400);

    if (!body.orderId) {
      if (!body.items?.length) return json({ error: "Carrinho vazio" }, 400);
      // Preço e nome vêm do cardápio do próprio estabelecimento
      const ids = [...new Set(body.items.map((i) => i.id))];
      const { data: menu, error } = await admin.from("menu_items")
        .select("id, name, price, available, categories(is_active)")
        .in("id", ids).eq("tenant_id", pay.tenantId);
      if (error) throw error;
      const byId = new Map((menu ?? []).map((m: any) => [m.id, m]));
      const usable = (id: string) => {
        const m = byId.get(id);
        return !!m && m.available && m.categories?.is_active !== false;
      };
      if (body.items.some((i) => !usable(i.id))) return json({ error: "Um dos itens não está mais disponível" }, 400);
      lines = body.items.map((i) => ({
        menu_item_id: i.id, name: byId.get(i.id).name, quantity: i.quantity, unit_price: Number(byId.get(i.id).price),
      }));

      // Pedido novo do cardápio público: respeita aberto/fechado e o pedido mínimo
      if (typeof body.menuPath === "string") {
        const itemsTotal = lines.reduce((sum, l) => sum + l.unit_price * l.quantity, 0);
        const { data: block } = await admin.rpc("public_order_block", { _tenant_id: pay.tenantId, _total: itemsTotal });
        if (block === "trial_expired") return json({ error: "Este estabelecimento não está recebendo novos pedidos no momento." }, 400);
        if (block === "tenant_closed") return json({ error: "Estabelecimento fechado. Não é possível enviar pedidos agora." }, 400);
        if (block) return json({ error: "O pedido ainda não atingiu o valor mínimo." }, 400);
      }
    }
    if (!lines.length) return json({ error: "Não há itens para cobrar" }, 400);

    const lineItems: any[] = lines.map((l) => ({
      price_data: { currency: "brl", product_data: { name: l.name }, unit_amount: Math.round(l.unit_price * 100) },
      quantity: l.quantity,
    }));

    // Conta da mesa: soma a taxa de serviço do estabelecimento
    if (body.tableBill === true) {
      const { data: tenantRow } = await admin.from("tenants").select("service_fee_percent").eq("id", pay.tenantId).maybeSingle();
      const consumedCents = lineItems.reduce((sum, li) => sum + li.price_data.unit_amount * li.quantity, 0);
      const feeCents = Math.round(consumedCents * Number(tenantRow?.service_fee_percent ?? 0) / 100);
      if (feeCents > 0) {
        lineItems.push({ price_data: { currency: "brl", product_data: { name: "Taxa de serviço" }, unit_amount: feeCents }, quantity: 1 });
      }
    }

    const metadata: Record<string, string> = {
      customer_name: body.customerName || "",
      customer_phone: body.customerPhone || "",
      table_name: body.tableName || "",
      order_type: body.orderType,
      items_json: JSON.stringify(lines),
      // Estabelecimento do pedido, para o aviso do pagamento gravar no lugar certo
      tenant_id: pay.tenantId,
    };
    // Pedido já gravado (venda do caixa): o aviso do pagamento só marca como pago, sem criar outro.
    if (body.orderId) metadata.order_id = body.orderId;
    if (body.orderType === "delivery") {
      metadata.delivery_address = body.deliveryAddress || "";
      metadata.delivery_neighborhood = body.deliveryNeighborhood || "";
      metadata.delivery_reference = body.deliveryReference || "";
    }

    const cancelPath = typeof body.menuPath === "string" && /^\/menu(\/[a-z0-9-]+)?$/.test(body.menuPath) ? body.menuPath : "/menu";
    const origin = req.headers.get("origin") || "https://beachserve.lovable.app";
    const stripe = new Stripe(pay.stripeSecretKey, { apiVersion: "2025-08-27.basil" });
    const session = await stripe.checkout.sessions.create({
      line_items: lineItems,
      mode: "payment",
      payment_method_types: ["card"],
      success_url: `${origin}/pagamento-sucesso?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}${cancelPath}`,
      metadata,
    });
    return json({ url: session.url });
  } catch (error) {
    console.error("Error creating checkout session:", error);
    return json({ error: "Não foi possível iniciar o pagamento com cartão" }, 500);
  }
});
