// Meios de pagamento de cada estabelecimento: as credenciais ficam em
// tenant_payment_credentials e só o backend as lê.
// deno-lint-ignore-file no-explicit-any

export type PaymentConfig = {
  tenantId: string;
  acceptsPix: boolean;
  acceptsCard: boolean;
  infinitepayHandle: string | null;
  stripeSecretKey: string | null;
  stripeWebhookSecret: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Sem estabelecimento informado vale o mais antigo ativo (links antigos de /menu). */
export async function resolveTenantId(admin: any, tenantId?: string | null): Promise<string | null> {
  if (isUuid(tenantId)) return tenantId;
  const { data } = await admin.from("tenants").select("id").eq("is_active", true)
    .order("created_at", { ascending: true }).limit(1).maybeSingle();
  return data?.id ?? null;
}

export async function getPaymentConfig(admin: any, tenantId: string): Promise<PaymentConfig | null> {
  const [tenant, creds] = await Promise.all([
    admin.from("tenants").select("accepts_pix_infinitepay, accepts_card_stripe").eq("id", tenantId).maybeSingle(),
    admin.from("tenant_payment_credentials")
      .select("infinitepay_handle, stripe_secret_key, stripe_webhook_secret").eq("tenant_id", tenantId).maybeSingle(),
  ]);
  if (tenant.error) throw tenant.error;
  if (creds.error) throw creds.error;
  if (!tenant.data) return null;
  return {
    tenantId,
    acceptsPix: !!tenant.data.accepts_pix_infinitepay,
    acceptsCard: !!tenant.data.accepts_card_stripe,
    infinitepayHandle: creds.data?.infinitepay_handle || null,
    stripeSecretKey: creds.data?.stripe_secret_key || null,
    stripeWebhookSecret: creds.data?.stripe_webhook_secret || null,
  };
}
