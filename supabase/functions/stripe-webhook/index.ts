import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { getPaymentConfig, isUuid } from "../_shared/payments.ts";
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

  const supabaseAdmin = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
  );

  try {
    const body = await req.text();
    const sig = req.headers.get("stripe-signature");

    // Cada estabelecimento tem o próprio endereço de aviso (?tenant=...) e as próprias chaves
    const tenantId = new URL(req.url).searchParams.get("tenant");
    if (!isUuid(tenantId)) throw new Error("Estabelecimento não informado no endereço do webhook");
    const pay = await getPaymentConfig(supabaseAdmin, tenantId);
    if (!pay?.stripeSecretKey || !pay.stripeWebhookSecret) throw new Error("Stripe não configurado neste estabelecimento");
    // Aviso sem assinatura válida não é aceito
    if (!sig) throw new Error("Assinatura do Stripe ausente");

    const stripe = new Stripe(pay.stripeSecretKey, { apiVersion: "2025-08-27.basil" });
    const event: Stripe.Event = await stripe.webhooks.constructEventAsync(body, sig, pay.stripeWebhookSecret);

    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const session = event.data.object as Stripe.Checkout.Session;

      // Only process paid sessions
      if (session.payment_status !== "paid") {
        console.log("Session not paid yet, skipping:", session.id);
        return new Response(JSON.stringify({ received: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const metadata = session.metadata || {};
      const itemsJson = metadata.items_json;

      // Venda do caixa: o pedido já existe, só marca como pago online.
      if (metadata.order_id) {
        const { data: paidOrder, error: payError } = await supabaseAdmin
          .from("orders").update({ payment_method: "online" }).eq("id", metadata.order_id).eq("tenant_id", tenantId)
          .select("id, order_number").maybeSingle();
        if (payError) throw payError;
        if (paidOrder) {
          await supabaseAdmin.from("app_settings").insert({
            tenant_id: tenantId,
            key: `stripe_session_${session.id}`,
            value: JSON.stringify({ order_id: paidOrder.id, order_number: paidOrder.order_number }),
          });
        }
        return new Response(JSON.stringify({ received: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (!itemsJson) {
        console.error("No items_json in metadata");
        return new Response(JSON.stringify({ received: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const items = JSON.parse(itemsJson);
      const total = items.reduce((sum: number, i: any) => sum + i.unit_price * i.quantity, 0);

      // Create the order
      const { data: newOrder, error: orderError } = await supabaseAdmin
        .from("orders")
        .insert({
          table_name: metadata.table_name || "Online",
          total,
          status: "novo",
          payment_method: "online",
          tenant_id: tenantId,
        })
        .select()
        .single();

      if (orderError) {
        console.error("Error creating order:", orderError);
        throw orderError;
      }

      // Create order items
      const orderItems = items.map((i: any) => ({
        order_id: newOrder.id,
        menu_item_id: i.menu_item_id,
        quantity: i.quantity,
        unit_price: i.unit_price,
      }));

      const { error: itemsError } = await supabaseAdmin
        .from("order_items")
        .insert(orderItems);

      if (itemsError) {
        console.error("Error creating order items:", itemsError);
        throw itemsError;
      }

      // Store the order_id in session metadata for the success page
      // We'll also store it in a lookup table for the success page to find
      await supabaseAdmin
        .from("app_settings")
        .insert({
          tenant_id: tenantId,
          key: `stripe_session_${session.id}`,
          value: JSON.stringify({
            order_id: newOrder.id,
            order_number: newOrder.order_number,
          }),
        });

      console.log(`Order #${newOrder.order_number} created for session ${session.id}`);
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Webhook error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    });
  }
});
