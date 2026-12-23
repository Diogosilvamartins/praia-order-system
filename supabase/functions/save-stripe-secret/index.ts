import { adminTenants } from "../_shared/tenant.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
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
    // Verify user is authenticated and is admin
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? ""
    );

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("Não autorizado");

    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token);
    if (authError || !user) throw new Error("Não autorizado");

    // Check admin role
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const { data: roleData } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .maybeSingle();

    if (!roleData) throw new Error("Acesso negado: apenas admins");

    const { secret, tenant_id } = await req.json();
    const { isDev, ids } = await adminTenants(supabaseAdmin, user.id);
    const tenantId = typeof tenant_id === "string" ? tenant_id : ids[0];
    if (!tenantId || (!isDev && !ids.includes(tenantId))) throw new Error("Acesso negado: estabelecimento inválido");
    if (!secret || !secret.startsWith("whsec_")) {
      throw new Error("Secret inválido");
    }

    // Store the webhook secret in the app_settings table (encrypted-like storage)
    // The stripe-webhook function will read it from here
    await supabaseAdmin
      .from("app_settings")
      .upsert(
        { key: "stripe_webhook_secret", value: secret, tenant_id: tenantId },
        { onConflict: "tenant_id,key" }
      );

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    });
  }
});
