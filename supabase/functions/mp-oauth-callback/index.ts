// Volta da autorização do Mercado Pago: troca o código pelos tokens da conta do estabelecimento.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { oauthConfigured, oauthRedirectUri, oauthToken } from "../_shared/mercadopago.ts";
import { PUBLISHED_ORIGIN } from "../_shared/mercadopago-rules.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const back = (origin: string, result: "ok" | "erro") =>
  new Response(null, { status: 302, headers: { ...corsHeaders, Location: `${origin}/settings/payments?mp=${result}` } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const query = new URL(req.url).searchParams;
  const state = query.get("state") ?? "";
  const code = query.get("code") ?? "";
  if (!UUID.test(state) || !code || code.length > 500 || !oauthConfigured()) return back(PUBLISHED_ORIGIN, "erro");

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  // O pedido de conexão só vale uma vez e por 15 minutos
  const { data: acc } = await admin.from("mercadopago_accounts")
    .update({ oauth_state: null }).eq("oauth_state", state).gt("oauth_state_expires_at", new Date().toISOString())
    .select("tenant_id, oauth_return_origin").maybeSingle();
  if (!acc) return back(PUBLISHED_ORIGIN, "erro");
  const origin = acc.oauth_return_origin || PUBLISHED_ORIGIN;
  try {
    const t: any = await oauthToken({ grant_type: "authorization_code", code, redirect_uri: oauthRedirectUri() });
    if (!t?.access_token) throw new Error("sem access_token");
    const { error } = await admin.from("mercadopago_accounts").update({
      mp_user_id: t.user_id != null ? String(t.user_id) : null,
      access_token: t.access_token, refresh_token: t.refresh_token ?? null, public_key: t.public_key ?? null,
      token_expires_at: t.expires_in ? new Date(Date.now() + Number(t.expires_in) * 1000).toISOString() : null,
      is_connected: true, connected_via: "oauth", environment: t.live_mode === false ? "sandbox" : "production",
    }).eq("tenant_id", acc.tenant_id);
    if (error) throw error;
    return back(origin, "ok");
  } catch (e) {
    console.error("mp-oauth-callback error:", (e as Error).message);
    return back(origin, "erro");
  }
});
