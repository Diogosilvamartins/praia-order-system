import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { getPaymentConfig, isUuid, resolveTenantId } from "../_shared/payments.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { items, customerName, customerPhone, tableName, orderType, deliveryAddress, deliveryNeighborhood, deliveryReference, orderId, tenantId, menuPath, tableBill } = await req.json();

    if (!items || items.length === 0) {
      throw new Error("Carrinho vazio");
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // O cartão cai na conta Stripe do estabelecimento do pedido, nunca numa chave geral
    let payTenantId: string | null = null;
    if (isUuid(orderId)) {
      const { data: owner } = await supabaseAdmin.from("orders").select("tenant_id").eq("id", orderId).maybeSingle();
      if (!owner) throw new Error("Pedido não encontrado");
      payTenantId = owner.tenant_id;
    } else {
      payTenantId = await resolveTenantId(supabaseAdmin, tenantId);
    }
    const pay = payTenantId ? await getPaymentConfig(supabaseAdmin, payTenantId) : null;
    if (!pay?.acceptsCard || !pay.stripeSecretKey) {
      return new Response(JSON.stringify({ error: "O pagamento com cartão não está ativo neste estabelecimento" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      });
    }

    // Pedido novo do cardápio público: respeita aberto/fechado e o pedido mínimo
    if (!isUuid(orderId) && typeof menuPath === "string") {
      const itemsTotal = items.reduce((sum: number, i: { price: number; quantity: number }) => sum + Number(i.price) * Number(i.quantity), 0);
      const { data: block } = await supabaseAdmin.rpc("public_order_block", { _tenant_id: pay.tenantId, _total: itemsTotal });
      if (block) {
        const message = block === "trial_expired"
          ? "Este estabelecimento não está recebendo novos pedidos no momento."
          : block === "tenant_closed"
          ? "Estabelecimento fechado. Não é possível enviar pedidos agora."
          : "O pedido ainda não atingiu o valor mínimo.";
        return new Response(JSON.stringify({ error: message }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 400,
        });
      }
    }

    const stripe = new Stripe(pay.stripeSecretKey, {
      apiVersion: "2025-08-27.basil",
    });

    // Build line items with price_data (dynamic menu items)
    const lineItems = items.map((item: { name: string; price: number; quantity: number }) => ({
      price_data: {
        currency: "brl",
        product_data: {
          name: item.name,
        },
        unit_amount: Math.round(item.price * 100), // Convert to centavos
      },
      quantity: item.quantity,
    }));

    // Conta da mesa: soma a taxa de serviço do estabelecimento
    if (tableBill === true) {
      const { data: tenantRow } = await supabaseAdmin.from("tenants").select("service_fee_percent").eq("id", pay.tenantId).maybeSingle();
      const consumedCents = lineItems.reduce((sum: number, li: any) => sum + li.price_data.unit_amount * li.quantity, 0);
      const feeCents = Math.round(consumedCents * Number(tenantRow?.service_fee_percent ?? 0) / 100);
      if (feeCents > 0) {
        lineItems.push({ price_data: { currency: "brl", product_data: { name: "Taxa de serviço" }, unit_amount: feeCents }, quantity: 1 });
      }
    }

    // Store order metadata to create the order after payment
    const metadata: Record<string, string> = {
      customer_name: customerName || "",
      customer_phone: customerPhone || "",
      table_name: tableName || "",
      order_type: orderType || "mesa",
      items_json: JSON.stringify(items.map((i: any) => ({
        menu_item_id: i.id,
        name: i.name,
        quantity: i.quantity,
        unit_price: i.price,
      }))),
    };

    // Pedido já gravado (venda do caixa): o aviso do pagamento só marca como pago, sem criar outro.
    if (isUuid(orderId)) metadata.order_id = orderId;

    // Estabelecimento do pedido, para o aviso do pagamento gravar no lugar certo
    metadata.tenant_id = pay.tenantId;
    const cancelPath = typeof menuPath === "string" && /^\/menu(\/[a-z0-9-]+)?$/.test(menuPath) ? menuPath : "/menu";

    if (orderType === "delivery") {
      metadata.delivery_address = deliveryAddress || "";
      metadata.delivery_neighborhood = deliveryNeighborhood || "";
      metadata.delivery_reference = deliveryReference || "";
    }

    const origin = req.headers.get("origin") || "https://id-preview--9fe3823a-bfab-4de2-bc1d-777b4f33aee5.lovable.app";

    const session = await stripe.checkout.sessions.create({
      line_items: lineItems,
      mode: "payment",
      payment_method_types: ["card"],
      success_url: `${origin}/pagamento-sucesso?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}${cancelPath}`,
      metadata,
    });

    return new Response(JSON.stringify({ url: session.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("Error creating checkout session:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
