// Conta Mercado Pago do estabelecimento: conectar (OAuth ou credenciais), testar, ligar e desconectar. Só o dono.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import { mp, MpError, oauthConfigured, oauthRedirectUri } from "../_shared/mercadopago.ts";
import { isTestAccount, PUBLISHED_ORIGIN } from "../_shared/mercadopago-rules.ts";

const Body = z.object({
  action: z.enum(["status", "connect_manual", "set_online", "disconnect", "oauth_start"]),
  tenant_id: z.string().uuid(),
  public_key: z.string().trim().max(300).optional(),
  access_token: z.string().trim().min(10).max(600).optional(),
  enabled: z.boolean().optional(),
});

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const token = req.headers.get("Authorization")?.replace("Bearer ", "");
    const { data: auth } = token ? await admin.auth.getUser(token) : { data: null as any };
    if (!auth?.user) return json({ error: "Entre na sua conta para continuar" }, 401);

    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: "Dados inválidos", fields: parsed.error.flatten().fieldErrors }, 400);
    const { action, tenant_id: tenantId } = parsed.data;

    // Só o dono do estabelecimento (ou o desenvolvedor do sistema)
    const [{ data: member }, { data: dev }] = await Promise.all([
      admin.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", auth.user.id).eq("role", "owner").maybeSingle(),
      admin.from("user_roles").select("role").eq("user_id", auth.user.id).eq("role", "owner").maybeSingle(),
    ]);
    if (!member && !dev) return json({ error: "Só o dono do estabelecimento pode alterar a conta Mercado Pago" }, 403);

    if (action === "status") return json({ oauth_available: oauthConfigured(), redirect_uri: dev ? oauthRedirectUri() : undefined });

    if (action === "connect_manual") {
      const accessToken = parsed.data.access_token;
      if (!accessToken) return json({ error: "Informe o Access Token" }, 400);
      let me: any;
      try {
        me = await mp("users/me", { token: accessToken });
      } catch (e) {
        if (e instanceof MpError) {
          return json({ error: "O Mercado Pago não aceitou este Access Token. Confira se colou o Access Token (não a Public Key).", status: e.status, details: e.body }, 400);
        }
        throw e;
      }
      const environment = isTestAccount(me, accessToken) ? "sandbox" : "production";
      const { error } = await admin.from("mercadopago_accounts").upsert({
        tenant_id: tenantId, mp_user_id: String(me.id), access_token: accessToken, refresh_token: null, token_expires_at: null,
        public_key: parsed.data.public_key || null, is_connected: true, environment, connected_via: "manual",
        oauth_state: null, oauth_state_expires_at: null,
      }, { onConflict: "tenant_id" });
      if (error) throw error;
      return json({ ok: true, environment, nickname: me.nickname ?? null });
    }

    if (action === "set_online") {
      const { data: acc } = await admin.from("mercadopago_accounts").select("is_connected").eq("tenant_id", tenantId).maybeSingle();
      if (parsed.data.enabled && !acc?.is_connected) return json({ error: "Conecte a conta Mercado Pago antes de ligar o pagamento online" }, 400);
      const { error } = await admin.from("mercadopago_accounts").update({ online_enabled: !!parsed.data.enabled }).eq("tenant_id", tenantId);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "disconnect") {
      const { error } = await admin.from("mercadopago_accounts").update({
        access_token: null, refresh_token: null, public_key: null, mp_user_id: null, token_expires_at: null,
        is_connected: false, online_enabled: false, connected_via: null, oauth_state: null,
      }).eq("tenant_id", tenantId);
      if (error) throw error;
      return json({ ok: true });
    }

    // oauth_start
    if (!oauthConfigured()) return json({ error: "A conexão rápida ainda não foi ativada neste sistema. Use as credenciais abaixo.", code: "oauth_not_configured" }, 400);
    const state = crypto.randomUUID();
    // Volta para a tela de onde saiu só quando é um endereço deste sistema
    let returnOrigin = PUBLISHED_ORIGIN;
    try {
      const o = new URL(req.headers.get("origin") ?? "");
      if (o.protocol === "https:" && (o.origin === PUBLISHED_ORIGIN || o.host === "id-preview--9fe3823a-bfab-4de2-bc1d-777b4f33aee5.lovable.app")) returnOrigin = o.origin;
    } catch { /* usa o endereço publicado */ }
    const { error } = await admin.from("mercadopago_accounts").upsert({
      tenant_id: tenantId, oauth_state: state, oauth_return_origin: returnOrigin,
      oauth_state_expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
    }, { onConflict: "tenant_id" });
    if (error) throw error;
    const url = new URL("https://auth.mercadopago.com.br/authorization");
    url.searchParams.set("client_id", Deno.env.get("MP_CLIENT_ID")!);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("platform_id", "mp");
    url.searchParams.set("state", state);
    url.searchParams.set("redirect_uri", oauthRedirectUri());
    return json({ url: url.toString() });
  } catch (error) {
    console.error("mp-account error:", error);
    return json({ error: (error as Error).message }, 500);
  }
});
