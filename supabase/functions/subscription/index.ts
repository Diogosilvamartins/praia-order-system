import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import {
  countOverdue, countPixOverdue, deriveStatus, extendPaidUntil, isInvoiceOverdue,
  BILLING_CYCLES, cyclePriceCents, effectivePlanId, isBillingCycle, isPlanId, isTrialExpired, PLAN_IDS, PLATFORM_INFINITEPAY_HANDLE, shouldBlock, trialEndsAt,
} from "./rules.ts";
import { adminTenants } from "../_shared/tenant.ts";
import { claimPaid, createPixLink, unclaim, webhookUrl } from "../_shared/infinitepay.ts";
import {
  confirmByReference, confirmPayment, createPix, functionUrl, mp, MpError, platformConfigured,
  unclaim as mpUnclaim,
} from "../_shared/mercadopago.ts";
import { isTestAccount, webhookPaymentId } from "../_shared/mercadopago-rules.ts";
import { CardSchema, payCard } from "../_shared/mercadopago-card.ts";

// A conta Mercado Pago da plataforma é de teste? (consulta guardada por 10 minutos)
let platformTest: { value: boolean; at: number } | null = null;
async function platformIsTest(): Promise<boolean> {
  if (platformTest && Date.now() - platformTest.at < 10 * 60_000) return platformTest.value;
  const value = isTestAccount(await mp("users/me"));
  platformTest = { value, at: Date.now() };
  return value;
}

const Body = z.object({
  action: z.enum(["status", "checkout", "pix_checkout", "pix_confirm", "mp_checkout", "mp_status", "mp_pay_card"]),
  card: CardSchema.optional(),
  method: z.enum(["pix", "card"]).optional(),
  payment_id: z.string().uuid().optional(),
  tenant_id: z.string().uuid().optional(),
  plan: z.enum(PLAN_IDS).optional(),
  cycle: z.enum(BILLING_CYCLES).optional(),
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

    // Um pagamento confirmado da mensalidade vale mais um período para o estabelecimento que o gerou.
    const grantPeriod = async (tenantId: string, payload: { cycle?: unknown; plan?: unknown } | null) => {
      await admin.from("tenant_subscriptions").upsert({ tenant_id: tenantId }, { onConflict: "tenant_id", ignoreDuplicates: true });
      const { data: cur } = await admin.from("tenant_subscriptions").select("pix_paid_until").eq("tenant_id", tenantId).single();
      const now = Math.floor(Date.now() / 1000);
      // Ciclo pago: mensal (+30 dias) ou anual (+365 dias)
      const paidCycle = isBillingCycle(payload?.cycle) ? payload.cycle : "monthly";
      const until = cur?.pix_paid_until ? Math.floor(new Date(cur.pix_paid_until).getTime() / 1000) : null;
      const { error } = await admin.from("tenant_subscriptions")
        .update({ pix_paid_until: new Date(extendPaidUntil(until, now, paidCycle) * 1000).toISOString(), billing_cycle: paidCycle, checked_at: null })
        .eq("tenant_id", tenantId);
      if (error) throw error;
      // O plano pago passa a valer na hora (upgrade ou troca)
      if (isPlanId(payload?.plan)) {
        const { error: planError } = await admin.from("tenants").update({ plan_tier: payload.plan }).eq("id", tenantId);
        if (planError) throw planError;
      }
    };

    // Pix do InfinitePay: cada link conta uma vez só.
    const confirmPix = async (p: { order_nsu: string; transaction_nsu?: string | null; slug?: string | null }) => {
      const { row, paid, fresh } = await claimPaid(admin, p);
      if (!row || row.kind !== "mensalidade" || !paid) return false;
      if (fresh) {
        try {
          await grantPeriod(row.tenant_id, row.payload);
        } catch (e) {
          await unclaim(admin, row.order_nsu);
          throw e;
        }
      }
      return true;
    };

    // Mercado Pago (conta da plataforma): cada cobrança conta uma vez só.
    const settleMp = async (r: { paid: boolean; fresh: boolean; row: { id: string; tenant_id: string; payload: unknown } | null }) => {
      if (r.fresh && r.row) {
        try {
          await grantPeriod(r.row.tenant_id, r.row.payload as { cycle?: unknown; plan?: unknown });
        } catch (e) {
          await mpUnclaim(admin, r.row.id);
          throw e;
        }
      }
      return r.paid;
    };

    // Aviso do Mercado Pago (sem assinatura): só vale depois de buscar o pagamento na conta da plataforma.
    if (new URL(req.url).searchParams.get("mp")) {
      const paymentId = webhookPaymentId(new URL(req.url).searchParams, raw);
      if (paymentId && platformConfigured()) await settleMp(await confirmPayment(admin, paymentId, { scope: "subscription" }));
      return json({ received: true });
    }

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

    if (action === "mp_status") {
      if (!parsed.data.payment_id) return json({ error: "payment_id obrigatório" }, 400);
      const { data: charge } = await admin.from("mercadopago_payments").select("id, status")
        .eq("id", parsed.data.payment_id).eq("scope", "subscription").maybeSingle();
      if (!charge) return json({ paid: false });
      if (charge.status === "paid") return json({ paid: true });
      if (charge.status !== "pending" || !platformConfigured()) return json({ paid: false });
      return json({ paid: await settleMp(await confirmByReference(admin, charge.id, { scope: "subscription" })) });
    }

    // Cartão da mensalidade dentro do sistema: token gerado no navegador, pagamento enviado pela conta da plataforma
    if (action === "mp_pay_card") {
      if (!parsed.data.payment_id || !parsed.data.card) return json({ error: "Dados do cartão incompletos" }, 400);
      const { data: charge } = await admin.from("mercadopago_payments").select("*")
        .eq("id", parsed.data.payment_id).eq("scope", "subscription").maybeSingle();
      if (!charge) return json({ error: "Cobrança não encontrada" }, 404);
      if (charge.status === "paid") return json({ paid: true });
      if (!platformConfigured() || !charge.payload?.payer_email) return json({ error: "O Mercado Pago ainda não está disponível para a mensalidade" }, 400);
      try {
        const result = await payCard(admin, charge, parsed.data.card, {
          description: "Assinatura do sistema", notificationUrl: functionUrl("subscription", "?mp=1"), payerEmail: charge.payload.payer_email,
        });
        if (result.status !== "approved" || !result.paymentId) return json({ paid: false, status: result.status, message: result.message });
        const paid = await settleMp(await confirmPayment(admin, result.paymentId, { scope: "subscription" }));
        return json({ paid, status: result.status, message: paid ? result.message : "O pagamento ainda não foi confirmado." });
      } catch (e) {
        if (e instanceof MpError) return json({ error: e.friendly, status: e.status, details: e.body }, 400);
        throw e;
      }
    }

    const key = Deno.env.get("PLATFORM_STRIPE_SECRET_KEY");
    if (!key) return json({ enabled: false, blocked: false });

    if (action === "pix_confirm") {
      if (!parsed.data.order_nsu) return json({ error: "order_nsu obrigatório" }, 400);
      return json({ paid: await confirmPix({ ...parsed.data, order_nsu: parsed.data.order_nsu }) });
    }
    const stripe = new Stripe(key, { apiVersion: "2025-08-27.basil" });

    // A mensalidade é de cada estabelecimento
    const tenantId = parsed.data.tenant_id ?? null;
    const { data: tenant } = tenantId
      ? await admin.from("tenants").select("id, name, is_active, created_at, trial_ends_at, plan_tier").eq("id", tenantId).maybeSingle()
      : { data: null };
    if (!tenant) {
      if (action === "status") return json({ enabled: true, blocked: false });
      return json({ error: "Estabelecimento não informado" }, 400);
    }

    // Quem está chamando? (dono/gerente do estabelecimento vê detalhes; os demais só sabem se está bloqueado)
    let userEmail: string | undefined;
    let isAdmin = false;
    let isDev = false;
    const token = req.headers.get("Authorization")?.replace("Bearer ", "");
    if (token) {
      const { data } = await admin.auth.getUser(token);
      if (data?.user) {
        userEmail = data.user.email;
        const who = await adminTenants(admin, data.user.id);
        isDev = who.isDev;
        isAdmin = isDev || who.ids.includes(tenant.id);
      }
    }

    // Preço do plano: o escolhido agora ou o que o estabelecimento já usa
    const { data: plans, error: plansError } = await admin.from("plans").select("id, name, price_cents");
    if (plansError) throw plansError;
    const planOf = (id: string) => (plans ?? []).find((p) => p.id === id);
    const chosenPlan = planOf(parsed.data.plan ?? effectivePlanId(tenant.plan_tier));
    if (!chosenPlan) return json({ error: "Plano não encontrado" }, 400);
    const cycle = parsed.data.cycle ?? "monthly";
    // Valor exato do ciclo: a mensalidade ou o total do ano (10 mensalidades)
    const monthlyPriceCents = cyclePriceCents(chosenPlan.price_cents as number, cycle);
    const chargeLabel = cycle === "annual"
      ? `Plano ${chosenPlan.name} - Anual (12 meses)`
      : `Plano ${chosenPlan.name} - Mensal`;

    await admin.from("tenant_subscriptions").upsert({ tenant_id: tenant.id }, { onConflict: "tenant_id", ignoreDuplicates: true });
    const { data: row } = await admin.from("tenant_subscriptions").select("*").eq("tenant_id", tenant.id).maybeSingle();
    // Mercado Pago da plataforma: conta de teste só aparece para o desenvolvedor do sistema
    let mercadoPago = false;
    if (isAdmin && platformConfigured()) {
      try { mercadoPago = isDev || !(await platformIsTest()); } catch (e) { console.error("mercadopago users/me:", (e as Error).message); }
    }

    let state = row ?? { stripe_customer_id: null, stripe_subscription_id: null, pix_paid_until: null, billing_cycle: "monthly", status: "sem_assinatura", overdue_count: 0, blocked: false, next_due_at: null, checked_at: null };
    let overdueInvoices: { amount: number; due: number | null; url: string | null }[] = [];

    const refresh = async () => {
      const now = Math.floor(Date.now() / 1000);
      const pixUntil = state.pix_paid_until ? Math.floor(new Date(state.pix_paid_until).getTime() / 1000) : null;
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
      // Sem nenhuma mensalidade paga, vale o período grátis do estabelecimento.
      const paid = !!live || !!pixUntil;
      const sec = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);
      const trialEnd = trialEndsAt(sec(tenant.created_at), tenant.trial_ends_at ? sec(tenant.trial_ends_at) : null);
      const trialExpired = isTrialExpired(paid, trialEnd, now);
      const inTrial = !paid && !trialExpired && count === 0 && !canceledForNonPayment;
      const periodEnd = live?.items?.data?.[0]?.current_period_end ?? pixUntil ?? (inTrial ? trialEnd : null);
      const update = {
        stripe_subscription_id: live?.id ?? null,
        status: trialExpired ? "teste_encerrado" : inTrial ? "teste" : deriveStatus(paid, count, canceledForNonPayment),
        overdue_count: count,
        // Fim do período grátis não fecha o painel: só os novos pedidos param (regra no banco, tenant_trial_expired)
        blocked: shouldBlock(count, canceledForNonPayment) || !tenant.is_active,
        next_due_at: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
        checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      await admin.from("tenant_subscriptions").update(update).eq("tenant_id", tenant.id);
      state = { ...state, ...update };
      // Assinatura no cartão: o plano é o que foi contratado no Stripe
      const cardCycle = live?.metadata?.cycle;
      if (isBillingCycle(cardCycle) && cardCycle !== state.billing_cycle) {
        await admin.from("tenant_subscriptions").update({ billing_cycle: cardCycle }).eq("tenant_id", tenant.id);
        state = { ...state, billing_cycle: cardCycle };
      }
      const cardPlan = live?.metadata?.plan;
      if (isPlanId(cardPlan) && cardPlan !== tenant.plan_tier) {
        await admin.from("tenants").update({ plan_tier: cardPlan }).eq("id", tenant.id);
        tenant.plan_tier = cardPlan;
      }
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
        priceCents: cyclePriceCents(planOf(effectivePlanId(tenant.plan_tier))?.price_cents ?? 0, isBillingCycle(state.billing_cycle) ? state.billing_cycle : "monthly"),
        billingCycle: isBillingCycle(state.billing_cycle) ? state.billing_cycle : "monthly",
        planId: tenant.plan_tier ?? null,
        overdueInvoices,
        hasCardSubscription: !!state.stripe_subscription_id,
        mercadoPago,
      });
    }

    if (action === "mp_checkout") {
      if (!isAdmin) return json({ error: "Apenas o administrador pode pagar a mensalidade" }, 403);
      if (!mercadoPago) return json({ error: "O Mercado Pago ainda não está disponível para a mensalidade" }, 400);
      const method = parsed.data.method ?? "pix";
      if (!userEmail) return json({ error: "Sua conta não tem e-mail para gerar o pagamento" }, 400);
      const publicKey = Deno.env.get("MP_PLATFORM_PUBLIC_KEY");
      if (method === "card" && !publicKey) return json({ error: "Falta cadastrar a Public Key da conta Mercado Pago do sistema para receber a mensalidade com cartão. Por enquanto, pague com Pix." }, 400);
      await refresh();
      if (state.stripe_subscription_id) return json({ error: "A mensalidade já é cobrada no cartão" }, 400);
      const { data: charge, error: chargeError } = await admin.from("mercadopago_payments")
        .insert({ tenant_id: tenant.id, scope: "subscription", kind: "mensalidade", method, amount_cents: monthlyPriceCents, payload: { plan: chosenPlan.id, cycle, payer_email: userEmail } })
        .select("id, amount_cents").single();
      if (chargeError) throw chargeError;
      const description = `Assinatura do sistema - ${chargeLabel}`;
      const notificationUrl = functionUrl("subscription", "?mp=1");
      try {
        if (method === "pix") {
          const pixCode = await createPix(charge, { description, payerEmail: userEmail!, notificationUrl });
          return json({ id: charge.id, method, amount_cents: charge.amount_cents, ...pixCode });
        }
        // Cartão: a tela mostra o formulário do Mercado Pago e devolve o token em "mp_pay_card"
        return json({ id: charge.id, method, amount_cents: charge.amount_cents, public_key: publicKey, payer_email: userEmail });
      } catch (e) {
        await admin.from("mercadopago_payments").delete().eq("id", charge.id).eq("status", "pending");
        if (e instanceof MpError) return json({ error: e.friendly, status: e.status, details: e.body }, 400);
        throw e;
      }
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
          tenantId: tenant.id,
          handle: Deno.env.get("PLATFORM_INFINITEPAY_HANDLE") || PLATFORM_INFINITEPAY_HANDLE,
          items: [{ quantity: 1, price: monthlyPriceCents, description: `Assinatura do sistema - ${chargeLabel}` }],
          payload: { plan: chosenPlan.id, cycle },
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
      const customer = await stripe.customers.create({ email: userEmail, name: tenant.name, metadata: { tenant_id: tenant.id } });
      customerId = customer.id;
      await admin.from("tenant_subscriptions").update({ stripe_customer_id: customerId }).eq("tenant_id", tenant.id);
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
          recurring: { interval: cycle === "annual" ? "year" as const : "month" as const },
          product_data: { name: `Assinatura do sistema - ${chargeLabel}` },
        },
      }],
      subscription_data: { metadata: { plan: chosenPlan.id, cycle, tenant_id: tenant.id } },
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
