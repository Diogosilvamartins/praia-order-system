import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Banknote, Copy, CreditCard, Eye, EyeOff, QrCode, Save } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { usePaymentMethods } from "@/hooks/use-payment-methods";

const SAVED_MASK = "•••••••••••• (salvo — digite para trocar)";

function saveError(error: unknown) {
  const message = (error as { message?: string })?.message ?? "";
  if (message.includes("pix_not_configured")) return "Informe a InfiniteTag antes de ativar o Pix";
  if (message.includes("card_not_configured")) return "Informe a chave secreta e o segredo do webhook antes de ativar o cartão";
  if (message.includes("not_allowed") || message.includes("row-level security")) return "Só o dono do estabelecimento pode alterar os meios de pagamento";
  return "Não foi possível salvar";
}

function SecretInput({
  id, value, onChange, saved, placeholder,
}: { id: string; value: string; onChange: (v: string) => void; saved: boolean; placeholder: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="flex gap-2">
      <Input
        id={id}
        type={visible ? "text" : "password"}
        autoComplete="off"
        value={value}
        maxLength={300}
        placeholder={saved ? SAVED_MASK : placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="font-mono"
      />
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="shrink-0"
        aria-label={visible ? "Ocultar" : "Mostrar"}
        onClick={() => setVisible((v) => !v)}
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </Button>
    </div>
  );
}

export default function PagamentosConfig() {
  const { tenantId, tenantRole, activeTenant } = useTenant();
  const methods = usePaymentMethods();
  const queryClient = useQueryClient();
  const isTenantOwner = tenantRole === "owner";

  const { data: saved, isLoading } = useQuery({
    queryKey: ["payment-credentials", tenantId],
    enabled: !!tenantId && isTenantOwner,
    queryFn: async () => {
      // As chaves secretas não voltam do banco: só a informação de que estão salvas.
      const { data, error } = await supabase
        .from("tenant_payment_credentials")
        .select("infinitepay_handle, infinitepay_client_id, stripe_publishable_key, has_infinitepay_client_secret, has_stripe_secret_key, has_stripe_webhook_secret")
        .eq("tenant_id", tenantId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const [pixOn, setPixOn] = useState(false);
  const [cardOn, setCardOn] = useState(false);
  const [handle, setHandle] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [publishableKey, setPublishableKey] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [saving, setSaving] = useState<"pix" | "card" | "cash" | null>(null);

  useEffect(() => {
    setPixOn(methods.pix);
    setCardOn(methods.card);
  }, [methods.pix, methods.card]);

  useEffect(() => {
    setHandle(saved?.infinitepay_handle ?? "");
    setClientId(saved?.infinitepay_client_id ?? "");
    setPublishableKey(saved?.stripe_publishable_key ?? "");
    setClientSecret("");
    setSecretKey("");
    setWebhookSecret("");
  }, [saved, tenantId]);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["payment-credentials", tenantId] }),
      queryClient.invalidateQueries({ queryKey: ["payment-methods", tenantId] }),
    ]);

  const webhookUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/stripe-webhook?tenant=${tenantId ?? ""}`;

  const savePix = async () => {
    if (!tenantId) return;
    const cleanHandle = handle.trim().replace(/^\$/, "");
    if (pixOn && !cleanHandle) return toast.error("Informe a InfiniteTag antes de ativar o Pix");
    setSaving("pix");
    try {
      const { error } = await supabase.from("tenant_payment_credentials").upsert(
        {
          tenant_id: tenantId,
          infinitepay_handle: cleanHandle || null,
          infinitepay_client_id: clientId.trim() || null,
          // Campo vazio mantém o segredo já salvo
          ...(clientSecret.trim() ? { infinitepay_client_secret: clientSecret.trim() } : {}),
        },
        { onConflict: "tenant_id" },
      );
      if (error) throw error;
      const { error: flagError } = await supabase.rpc("set_tenant_payment_methods", { _tenant_id: tenantId, _pix: pixOn });
      if (flagError) throw flagError;
      await refresh();
      toast.success("Configurações InfinitePay salvas!");
    } catch (error) {
      toast.error(saveError(error));
    } finally {
      setSaving(null);
    }
  };

  const saveCard = async () => {
    if (!tenantId) return;
    const pk = publishableKey.trim();
    const sk = secretKey.trim();
    const wh = webhookSecret.trim();
    if (pk && !pk.startsWith("pk_")) return toast.error("A chave publicável começa com pk_");
    if (sk && !/^(sk|rk)_/.test(sk)) return toast.error("A chave secreta começa com sk_ ou rk_");
    if (wh && !wh.startsWith("whsec_")) return toast.error("O segredo do webhook começa com whsec_");
    if (cardOn && !(sk || saved?.has_stripe_secret_key)) return toast.error("Informe a chave secreta antes de ativar o cartão");
    if (cardOn && !(wh || saved?.has_stripe_webhook_secret)) return toast.error("Informe o segredo do webhook antes de ativar o cartão");
    setSaving("card");
    try {
      const { error } = await supabase.from("tenant_payment_credentials").upsert(
        {
          tenant_id: tenantId,
          stripe_publishable_key: pk || null,
          ...(sk ? { stripe_secret_key: sk } : {}),
          ...(wh ? { stripe_webhook_secret: wh } : {}),
        },
        { onConflict: "tenant_id" },
      );
      if (error) throw error;
      const { error: flagError } = await supabase.rpc("set_tenant_payment_methods", { _tenant_id: tenantId, _card: cardOn });
      if (flagError) throw flagError;
      await refresh();
      toast.success("Configurações do Stripe salvas!");
    } catch (error) {
      toast.error(saveError(error));
    } finally {
      setSaving(null);
    }
  };

  const saveCash = async (on: boolean) => {
    if (!tenantId) return;
    setSaving("cash");
    try {
      const { error } = await supabase.rpc("set_tenant_payment_methods", { _tenant_id: tenantId, _cash: on });
      if (error) throw error;
      await refresh();
      toast.success(on ? "Pagamento presencial ativado!" : "Pagamento presencial desativado!");
    } catch (error) {
      toast.error(saveError(error));
    } finally {
      setSaving(null);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-2xl">
        <div>
          <Link to="/configuracoes" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Configurações
          </Link>
          <h1 className="text-2xl font-bold text-foreground mt-2">Meios de Pagamento</h1>
          <p className="text-sm text-muted-foreground">
            Contas que recebem as vendas de {activeTenant?.name ?? "este estabelecimento"}. Cada estabelecimento usa as próprias contas.
          </p>
        </div>

        {!isTenantOwner ? (
          <div className="glass rounded-xl p-6 text-sm text-muted-foreground">
            Só o dono do estabelecimento pode ver e alterar os meios de pagamento.
          </div>
        ) : (
          <>
            {/* Pix */}
            <section className="glass rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-primary/10"><QrCode className="h-5 w-5 text-primary" /></div>
                <div className="flex-1">
                  <h2 className="font-semibold text-foreground">Pix via InfinitePay</h2>
                  <p className="text-sm text-muted-foreground">O Pix das mesas e dos pedidos cai nesta conta</p>
                </div>
                <Switch aria-label="Aceitar Pix via InfinitePay" checked={pixOn} onCheckedChange={setPixOn} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pix-handle">InfiniteTag</Label>
                <Input id="pix-handle" value={handle} maxLength={60} placeholder="minhabarraca" onChange={(e) => setHandle(e.target.value)} />
                <p className="text-xs text-muted-foreground">
                  É o nome com $ no aplicativo InfinitePay (pode digitar sem o $). Ative também o Checkout Integrado em Vendas → Checkout → Configurações.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="pix-client-id">Client ID (opcional)</Label>
                <Input id="pix-client-id" value={clientId} maxLength={200} autoComplete="off" onChange={(e) => setClientId(e.target.value)} className="font-mono" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pix-client-secret">Client Secret (opcional)</Label>
                <SecretInput id="pix-client-secret" value={clientSecret} onChange={setClientSecret} saved={!!saved?.has_infinitepay_client_secret} placeholder="" />
                <p className="text-xs text-muted-foreground">As credenciais de API são opcionais: hoje a cobrança usa só a InfiniteTag.</p>
              </div>
              <Button onClick={savePix} disabled={saving !== null || isLoading} className="gap-2">
                <Save className="h-4 w-4" /> Salvar Configurações InfinitePay
              </Button>
            </section>

            {/* Cartão */}
            <section className="glass rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-primary/10"><CreditCard className="h-5 w-5 text-primary" /></div>
                <div className="flex-1">
                  <h2 className="font-semibold text-foreground">Cartão via Stripe</h2>
                  <p className="text-sm text-muted-foreground">O cartão das mesas e dos pedidos cai nesta conta Stripe</p>
                </div>
                <Switch aria-label="Aceitar cartão via Stripe" checked={cardOn} onCheckedChange={setCardOn} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="stripe-pk">Chave publicável</Label>
                <Input id="stripe-pk" value={publishableKey} maxLength={300} placeholder="pk_live_..." autoComplete="off" onChange={(e) => setPublishableKey(e.target.value)} className="font-mono" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="stripe-sk">Chave secreta</Label>
                <SecretInput id="stripe-sk" value={secretKey} onChange={setSecretKey} saved={!!saved?.has_stripe_secret_key} placeholder="sk_live_..." />
              </div>
              <div className="bg-secondary/50 rounded-xl p-4 space-y-2">
                <Label htmlFor="stripe-webhook-url">URL do Webhook</Label>
                <div className="flex gap-2">
                  <Input id="stripe-webhook-url" readOnly value={webhookUrl} className="font-mono text-xs" />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="shrink-0"
                    aria-label="Copiar URL do Webhook"
                    onClick={() => {
                      navigator.clipboard.writeText(webhookUrl);
                      toast.success("URL copiada!");
                    }}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Cole esta URL no painel do Stripe → Webhooks, com os eventos{" "}
                  <code className="bg-background px-1 rounded">checkout.session.completed</code> e{" "}
                  <code className="bg-background px-1 rounded">checkout.session.async_payment_succeeded</code>.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="stripe-wh">Segredo do webhook</Label>
                <SecretInput id="stripe-wh" value={webhookSecret} onChange={setWebhookSecret} saved={!!saved?.has_stripe_webhook_secret} placeholder="whsec_..." />
                <p className="text-xs text-muted-foreground">Aparece no Stripe depois de criar o webhook (Signing secret).</p>
              </div>
              <Button onClick={saveCard} disabled={saving !== null || isLoading} className="gap-2">
                <Save className="h-4 w-4" /> Salvar Configurações Stripe
              </Button>
            </section>

            {/* Presencial */}
            <section className="glass rounded-xl p-6">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-primary/10"><Banknote className="h-5 w-5 text-primary" /></div>
                <div className="flex-1">
                  <h2 className="font-semibold text-foreground">Pagamento Presencial (Dinheiro / Maquininha)</h2>
                  <p className="text-sm text-muted-foreground">O cliente paga direto no caixa ou com o garçom</p>
                </div>
                <Switch
                  aria-label="Aceitar pagamento presencial"
                  checked={methods.cash}
                  disabled={saving !== null || methods.isLoading}
                  onCheckedChange={saveCash}
                />
              </div>
            </section>
          </>
        )}
      </div>
    </AppLayout>
  );
}
