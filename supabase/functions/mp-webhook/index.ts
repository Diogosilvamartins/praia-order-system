// Aviso do Mercado Pago sobre pagamentos de pedidos (conta de cada estabelecimento).
// O aviso não é assinado: serve só de gatilho; situação e valor vêm do pagamento buscado no Mercado Pago.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { confirmPayment, getTenantAccount, unclaim } from "../_shared/mercadopago.ts";
import { settleOrderCharge, undoOrderCharge } from "../_shared/mercadopago-orders.ts";
import { webhookPaymentId } from "../_shared/mercadopago-rules.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const query = new URL(req.url).searchParams;
  const tenantId = query.get("tenant") ?? "";
  const body = await req.json().catch(() => null);
  const paymentId = webhookPaymentId(query, body);
  if (!paymentId || !UUID.test(tenantId)) return json({ received: true });

  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const account = await getTenantAccount(admin, tenantId);
    if (!account) return json({ received: true });
    const r = await confirmPayment(admin, paymentId, { scope: "order", token: account.access_token, tenantId });
    if (r.fresh && r.row) {
      try { await settleOrderCharge(admin, r.row); } catch (e) { await unclaim(admin, r.row.id); throw e; }
    }
    if ("refunded" in r && r.refunded && r.row) await undoOrderCharge(admin, r.row);
    return json({ received: true });
  } catch (error) {
    // 500 faz o Mercado Pago tentar de novo
    console.error("mp-webhook error:", error);
    return json({ error: "Falha ao confirmar o pagamento" }, 500);
  }
});
