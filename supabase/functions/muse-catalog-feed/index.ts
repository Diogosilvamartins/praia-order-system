// Dados públicos de um estabelecimento (loja, horários, produtos e eventos) em JSON,
// para ferramentas de divulgação. Só devolve o que o cardápio público já mostra.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";

const SITE_URL = (Deno.env.get("PUBLIC_SITE_URL") ?? "https://beachserve.lovable.app").replace(/\/$/, "");
const Slug = z.string().trim().toLowerCase().regex(/^[a-z0-9-]{1,80}$/);

const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", ...extra } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return json({ error: "Método não permitido" }, 405);

  try {
    const slug = Slug.safeParse(new URL(req.url).searchParams.get("slug") ?? "");
    if (!slug.success) return json({ error: "Informe o endereço do estabelecimento em ?slug=" }, 400);

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: tenant } = await admin.from("tenants")
      .select("id, name, slug, description, logo_url, banner_url, phone, address, address_reference, opening_hours, prep_time_minutes, min_order_amount")
      .eq("slug", slug.data).eq("is_active", true).maybeSingle();
    if (!tenant) return json({ error: "Estabelecimento não encontrado" }, 404);
    const { data: inPlan } = await admin.rpc("tenant_has_feature", { _tenant_id: tenant.id, _feature: "instagram" });
    if (!inPlan) return json({ error: "A divulgação não faz parte do plano deste estabelecimento" }, 403);

    const [products, events, open] = await Promise.all([
      admin.from("menu_items").select("name, description, price, image, categories(name, is_active, display_order)")
        .eq("tenant_id", tenant.id).eq("available", true).order("name").limit(500),
      admin.rpc("get_public_events", { _tenant_id: tenant.id }),
      admin.rpc("tenant_is_open", { _tenant_id: tenant.id }),
    ]);
    if (products.error) throw products.error;
    if (events.error) throw events.error;

    const { id: _id, ...store } = tenant;
    return json({
      generated_at: new Date().toISOString(),
      store: { ...store, menu_url: `${SITE_URL}/menu/${tenant.slug}`, open_now: open.data ?? null, timezone: "America/Sao_Paulo" },
      products: (products.data ?? [])
        .filter((p: any) => p.categories?.is_active !== false)
        .sort((a: any, b: any) => (a.categories?.display_order ?? 9999) - (b.categories?.display_order ?? 9999))
        .map((p: any) => ({
          name: p.name, description: p.description, price: Number(p.price), currency: "BRL",
          category: p.categories?.name ?? null, image_url: p.image ?? null,
        })),
      events: (events.data ?? []).map(({ id: _eventId, ...event }: any) => event),
    }, 200, { "Cache-Control": "public, max-age=300" });
  } catch {
    return json({ error: "Não foi possível carregar os dados" }, 500);
  }
});
