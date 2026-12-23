import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import {
  countOverdue, countPixOverdue, deriveStatus, extendPaidUntil, isInvoiceOverdue,
  getMonthlyPriceCents, MONTHLY_PRICE_SETTING, PLATFORM_INFINITEPAY_HANDLE, shouldBlock,
} from "./rules.ts";
import { claimPaid, createPixLink, unclaim, webhookUrl } from "../_shared/infinitepay.ts";

const Body = z.object({
  action: z.enum(["status", "checkout", "pix_checkout", "pix_confirm"]),
  order_nsu: z.string().uuid().optional(),
  transaction_nsu: z.string().max(200).optional().nullable(),
  slug: z.string().max(200).optional().nullable(),
});
const STALE_MS = 30 * 60 * 1000;
const LIVE = ["active", "trialing", "past_due", "unpaid", "incomplete"];

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const raw = await req.json().catch(() => ({}));
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Um Pix da mensalidade confirmado no InfinitePay vale mais um mês (cada link conta uma vez só).
    const confirmPix = async (p: { order_nsu: string; transaction_nsu?: string | null; slug?: string | null }) => {
      const { row, paid, fresh } = await claimPaid(admin, p);
      if (!row || row.kind !== "mensalidade" || !paid) return false;
      if (fresh) {
        try {
          const { data: cur } = await admin.from("platform_subscription").select("pix_paid_until").eq("id", true).single();
          const now = Math.floor(Date.now() / 1000);
          const until = cur?.pix_paid_until ? Math.floor(new Date(cur.pix_paid_until).getTime() / 1000) : null;
          const { error } = await admin.from("platform_subscription")
            .update({ pix_paid_until: new Date(extendPaidUntil(until, now) * 1000).toISOString(), checked_at: null })
            .eq("id", true);
          if (error) throw error;
        } catch (e) {
          await unclaim(admin, row.order_nsu);
          throw e;
        }
      }
      return true;
    };

    // Aviso do InfinitePay (sem assinatura): só vale depois de conferido no payment_check.
    if (new URL(req.url).searchParams.get("webhook")) {
      const nsu = z.string().uuid().safeParse(raw?.order_nsu);
      if (!nsu.success) return json({ error: "order_nsu inválido" }, 400);
      await confirmPix({ order_nsu: nsu.data, transaction_nsu: raw.transaction_nsu, slug: raw.invoice_slug });
      return json({ received: true });
    }

    const parsed = Body.safeParse(raw);
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    const { action } = parsed.data;

    const key = Deno.env.get("PLATFORM_STRIPE_SECRET_KEY");
    if (!key) return json({ enabled: false, blocked: false });

    if (action === "pix_confirm") {
      if (!parsed.data.order_nsu) return json({ error: "order_nsu obrigatório" }, 400);
      return json({ paid: await confirmPix({ ...parsed.data, order_nsu: parsed.data.order_nsu }) });
    }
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

    const { data: priceSetting, error: priceError } = await admin.from("app_settings")
      .select("value").eq("key", MONTHLY_PRICE_SETTING).order("updated_at", { ascending: false }).limit(1).maybeSingle();
    if (priceError) throw priceError;
    const monthlyPriceCents = getMonthlyPriceCents(priceSetting?.value);

    const { data: row } = await admin.from("platform_subscription").select("*").eq("id", true).maybeSingle();
    let state = row ?? { stripe_customer_id: null, stripe_subscription_id: null, pix_paid_until: null, status: "sem_assinatura", overdue_count: 0, blocked: false, next_due_at: null, checked_at: null };
    let overdueInvoices: { amount: number; due: number | null; url: string | null }[] = [];

    const refresh = async () => {
      const now = Math.floor(Date.now() / 1000);
      const pixUntil = state.pix_paid_until ? Math.floor(new Date(state.pix_paid_until).getTime() / 1000) : null;
      if (!state.stripe_customer_id && !pixUntil) return;
      const [subs, invs] = state.stripe_customer_id
        ? await Promise.all([
          stripe.subscriptions.list({ customer: state.stripe_customer_id, status: "all", limit: 10 }),
          stripe.invoices.list({ customer: state.stripe_customer_id, limit: 36 }),
        ])
        : [{ data: [] }, { data: [] }];
      const live = subs.data.find((s) => LIVE.includes(s.status));
      const canceledForNonPayment = !live &&
        subs.data.some((s) => s.status === "canceled" && s.cancellation_details?.reason === "payment_failed");
      const overdue = invs.data.filter((i) => isInvoiceOverdue(i, now));
      overdueInvoices = overdue.map((i) => ({ amount: i.amount_due, due: i.due_date ?? i.created, url: i.hosted_invoice_url ?? null }));
      // Com assinatura no cartão, vale o Stripe; sem ela, vale o período pago por Pix.
      const count = countOverdue(invs.data, now) + (live ? 0 : countPixOverdue(pixUntil, now));
      const periodEnd = live?.items?.data?.[0]?.current_period_end ?? pixUntil;
      const update = {
        stripe_subscription_id: live?.id ?? null,
        status: deriveStatus(!!live || !!pixUntil, count, canceledForNonPayment),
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
        priceCents: monthlyPriceCents,
        overdueInvoices,
        hasCardSubscription: !!state.stripe_subscription_id,
      });
    }

    if (action === "pix_checkout") {
      if (!isAdmin) return json({ error: "Apenas o administrador pode pagar a mensalidade" }, 403);
      await refresh();
      if (state.stripe_subscription_id) return json({ error: "A mensalidade já é cobrada no cartão" }, 400);
      const origin = req.headers.get("origin");
      if (!origin) return json({ error: "Origem do pedido não informada" }, 400);
      try {
        const url = await createPixLink(admin, {
          kind: "mensalidade",
          handle: Deno.env.get("PLATFORM_INFINITEPAY_HANDLE") || PLATFORM_INFINITEPAY_HANDLE,
          items: [{ quantity: 1, price: monthlyPriceCents, description: "Mensalidade do sistema" }],
          redirectUrl: `${origin}/assinatura`,
          webhookUrl: webhookUrl("subscription"),
        });
        return json({ url });
      } catch (e) {
        return json({ error: (e as Error).message }, 400);
      }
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
          unit_amount: monthlyPriceCents,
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
          pix: { mandate_options: { amount: monthlyPriceCents } },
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
