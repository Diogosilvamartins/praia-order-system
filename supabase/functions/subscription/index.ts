import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import { countOverdue, deriveStatus, isInvoiceOverdue, MONTHLY_PRICE_CENTS, shouldBlock } from "./rules.ts";

const Body = z.object({ action: z.enum(["status", "checkout"]) });
const STALE_MS = 30 * 60 * 1000;
const LIVE = ["active", "trialing", "past_due", "unpaid", "incomplete"];

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    const { action } = parsed.data;

    const key = Deno.env.get("PLATFORM_STRIPE_SECRET_KEY");
    if (!key) return json({ enabled: false, blocked: false });

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const stripe = new Stripe(key, { apiVersion: "2025-08-27.basil" });

    // Quem está chamando? (admin vê detalhes; os demais só sabem se está bloqueado)
    let userEmail: string | undefined;
    let isAdmin = false;
    const token = req.headers.get("Authorization")?.replace("Bearer ", "");
    if (token) {
      const { data } = await admin.auth.getUser(token);
      if (data?.user) {
        userEmail = data.user.email;
        const { data: role } = await admin
          .from("user_roles").select("role").eq("user_id", data.user.id).eq("role", "admin").maybeSingle();
        isAdmin = !!role;
      }
    }

    const { data: row } = await admin.from("platform_subscription").select("*").eq("id", true).maybeSingle();
    let state = row ?? { stripe_customer_id: null, status: "sem_assinatura", overdue_count: 0, blocked: false, next_due_at: null, checked_at: null };
    let overdueInvoices: { amount: number; due: number | null; url: string | null }[] = [];

    const refresh = async () => {
      if (!state.stripe_customer_id) return;
      const now = Math.floor(Date.now() / 1000);
      const [subs, invs] = await Promise.all([
        stripe.subscriptions.list({ customer: state.stripe_customer_id, status: "all", limit: 10 }),
        stripe.invoices.list({ customer: state.stripe_customer_id, limit: 36 }),
      ]);
      const live = subs.data.find((s) => LIVE.includes(s.status));
      const canceledForNonPayment = !live &&
        subs.data.some((s) => s.status === "canceled" && s.cancellation_details?.reason === "payment_failed");
      const overdue = invs.data.filter((i) => isInvoiceOverdue(i, now));
      overdueInvoices = overdue.map((i) => ({ amount: i.amount_due, due: i.due_date ?? i.created, url: i.hosted_invoice_url ?? null }));
      const count = countOverdue(invs.data, now);
      const periodEnd = live?.items?.data?.[0]?.current_period_end;
      const update = {
        stripe_subscription_id: live?.id ?? null,
        status: deriveStatus(!!live, count, canceledForNonPayment),
        overdue_count: count,
        blocked: shouldBlock(count, canceledForNonPayment),
        next_due_at: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
        checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      await admin.from("platform_subscription").update(update).eq("id", true);
      state = { ...state, ...update };
    };

    if (action === "status") {
      const stale = !state.checked_at || Date.now() - new Date(state.checked_at).getTime() > STALE_MS;
      if (isAdmin || stale) await refresh();
      if (!isAdmin) return json({ enabled: true, blocked: state.blocked });
      return json({
        enabled: true,
        blocked: state.blocked,
        status: state.status,
        overdueCount: state.overdue_count,
        nextDueAt: state.next_due_at,
        priceCents: MONTHLY_PRICE_CENTS,
        overdueInvoices,
      });
    }

    // checkout
    if (!isAdmin) return json({ error: "Apenas o administrador pode assinar" }, 403);
    await refresh();
    if (state.stripe_subscription_id) return json({ error: "Já existe uma assinatura ativa" }, 400);

    let customerId = state.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create({ email: userEmail });
      customerId = customer.id;
      await admin.from("platform_subscription").update({ stripe_customer_id: customerId }).eq("id", true);
    }

    const origin = req.headers.get("origin") ?? "";
    const base = {
      mode: "subscription" as const,
      customer: customerId,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "brl",
          unit_amount: MONTHLY_PRICE_CENTS,
          recurring: { interval: "month" as const },
          product_data: { name: "Mensalidade do sistema" },
        },
      }],
      success_url: `${origin}/assinatura?ok=1`,
      cancel_url: `${origin}/assinatura`,
    };
    // 1ª tentativa: cartão + Pix (Pix Automático: o cliente autoriza no banco a cobrança mensal).
    // Se a conta ainda não tiver o Pix liberado para mensalidade, cai para os meios automáticos e, por fim, só cartão.
    let session;
    let pixError: string | null = null;
    try {
      session = await stripe.checkout.sessions.create({
        ...base,
        payment_method_types: ["card", "pix"],
        payment_method_options: {
          pix: { mandate_options: { amount: MONTHLY_PRICE_CENTS, amount_type: "maximum", payment_schedule: "monthly" } },
        },
        // deno-lint-ignore no-explicit-any
      } as any);
    } catch (e) {
      pixError = (e as Error).message ?? "erro desconhecido";
      console.error("subscription checkout: pix unavailable:", pixError);
    }
    if (!session) {
      try {
        session = await stripe.checkout.sessions.create(base);
      } catch (e) {
        const msg = (e as Error).message ?? "";
        if (!msg.includes("No valid payment method types")) throw e;
        console.error("subscription checkout: no automatic payment methods, retrying with card");
        try {
          session = await stripe.checkout.sessions.create({ ...base, payment_method_types: ["card"] });
        } catch (e2) {
          console.error("subscription checkout card fallback error:", e2);
          return json({
            error: "O Stripe não liberou nenhuma forma de pagamento para mensalidade nesta conta. Detalhe: " + (e2 as Error).message,
          }, 400);
        }
      }
    }
    if (pixError) return json({ url: session.url, pixError });
    return json({ url: session.url });
  } catch (error) {
    console.error("subscription error:", error);
    return json({ error: (error as Error).message }, 500);
  }
});
