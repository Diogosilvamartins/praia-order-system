import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { AppLayout } from "@/components/AppLayout";
import { useAppSettings } from "@/hooks/use-app-settings";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Save, MessageCircle, Truck, Store, QrCode, Copy, Check, Bell, CreditCard } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { normalizePixKey } from "@/lib/pix-qr";
import { useQueryClient } from "@tanstack/react-query";
import { useUserRoles } from "@/hooks/useUserRoles";
import { getMonthlyPriceCents, MONTHLY_PRICE_SETTING, parseMonthlyPrice } from "../../supabase/functions/subscription/rules";

export default function Configuracoes() {
  const { getSetting, updateSetting, isLoading } = useAppSettings();
  const { isOwner } = useUserRoles();
  const queryClient = useQueryClient();
  const [monthlyPrice, setMonthlyPrice] = useState("");
  const savedMonthlyPrice = getSetting(MONTHLY_PRICE_SETTING);
  useEffect(() => {
    if (!isLoading) setMonthlyPrice((getMonthlyPriceCents(savedMonthlyPrice) / 100).toFixed(2).replace(".", ","));
  }, [savedMonthlyPrice, isLoading]);
  const [whatsapp, setWhatsapp] = useState("");
  const [deliveryFee, setDeliveryFee] = useState("");
  const [storeName, setStoreName] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [copied, setCopied] = useState(false);
  const [waiterCallMode, setWaiterCallMode] = useState("broadcast");
  const [stripeWebhookSecret, setStripeWebhookSecret] = useState("");
  const [pixTag, setPixTag] = useState("");
  const savedPixTag = getSetting("infinitepay_handle");
  useEffect(() => { if (savedPixTag) setPixTag(savedPixTag); }, [savedPixTag]);
  const [pixKey, setPixKey] = useState("");
  const savedPixKey = getSetting("pix_key");
  useEffect(() => { if (savedPixKey) setPixKey(savedPixKey); }, [savedPixKey]);

  const garcomUrl = `${window.location.origin}/garcom`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(garcomUrl);
    setCopied(true);
    toast.success("Link copiado!");
    setTimeout(() => setCopied(false), 2000);
  };
  useEffect(() => {
    const savedWhatsapp = getSetting("whatsapp_number");
    if (savedWhatsapp) setWhatsapp(savedWhatsapp);
    const savedFee = getSetting("delivery_fee");
    if (savedFee) setDeliveryFee(savedFee);
    const savedStore = getSetting("store_name");
    if (savedStore) setStoreName(savedStore);
    const savedCnpj = getSetting("store_cnpj");
    if (savedCnpj) setCnpj(savedCnpj);
    const savedMode = getSetting("waiter_call_mode");
    if (savedMode) setWaiterCallMode(savedMode);
    const savedWebhook = getSetting("stripe_webhook_secret_masked");
    if (savedWebhook) setStripeWebhookSecret(""); // Don't show the actual secret
  }, [getSetting("whatsapp_number"), getSetting("delivery_fee"), getSetting("store_name"), getSetting("store_cnpj"), getSetting("waiter_call_mode"), getSetting("stripe_webhook_secret_masked")]);

  const handleSaveWhatsApp = async () => {
    const cleaned = whatsapp.replace(/\D/g, "");
    if (cleaned.length < 10 || cleaned.length > 15) {
      toast.error("Número inválido. Use o formato: 5533999999999");
      return;
    }
    try {
      await updateSetting.mutateAsync({ key: "whatsapp_number", value: cleaned });
      toast.success("Número do WhatsApp atualizado!");
    } catch {
      toast.error("Erro ao salvar configuração");
    }
  };

  const handleSaveMonthlyPrice = async () => {
    const cents = parseMonthlyPrice(monthlyPrice);
    if (cents === null) {
      toast.error("Informe um valor maior que zero, com até duas casas decimais.");
      return;
    }
    try {
      await updateSetting.mutateAsync({ key: MONTHLY_PRICE_SETTING, value: String(cents) });
      setMonthlyPrice((cents / 100).toFixed(2).replace(".", ","));
      await queryClient.invalidateQueries({ queryKey: ["subscription-status"] });
      toast.success("Valor da mensalidade salvo!");
    } catch {
      toast.error("Não foi possível salvar o valor da mensalidade.");
    }
  };

  const handleSaveDeliveryFee = async () => {
    const fee = parseFloat(deliveryFee);
    if (isNaN(fee) || fee < 0) {
      toast.error("Taxa de entrega inválida");
      return;
    }
    try {
      await updateSetting.mutateAsync({ key: "delivery_fee", value: fee.toFixed(2) });
      toast.success("Taxa de entrega atualizada!");
    } catch {
      toast.error("Erro ao salvar configuração");
    }
  };

  const handleSaveStore = async () => {
    try {
      await updateSetting.mutateAsync({ key: "store_name", value: storeName.trim() });
      if (cnpj.trim()) {
        await updateSetting.mutateAsync({ key: "store_cnpj", value: cnpj.replace(/\D/g, "") });
      }
      toast.success("Dados do estabelecimento atualizados!");
    } catch {
      toast.error("Erro ao salvar configuração");
    }
  };

  const formatCnpj = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 14);
    return digits
      .replace(/^(\d{2})(\d)/, "$1.$2")
      .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/\.(\d{3})(\d)/, ".$1/$2")
      .replace(/(\d{4})(\d)/, "$1-$2");
  };

  const inputClass = "w-full mt-1 px-4 py-2.5 rounded-xl bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition";

  return (
    <AppLayout>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-6"
      >
        <div>
          <h1 className="text-3xl font-display font-bold text-foreground">Configurações</h1>
          <p className="text-muted-foreground mt-1">Ajustes gerais do sistema ⚙️</p>
        </div>

        {isOwner && (
        <div className="glass rounded-xl p-6 max-w-lg space-y-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-primary/10">
              <CreditCard className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">Mensalidade do sistema</h2>
              <p className="text-sm text-muted-foreground">Só o desenvolvedor vê este campo</p>
            </div>
          </div>
          <div>
            <label htmlFor="monthly-price" className="text-sm font-medium text-foreground">Valor da mensalidade (R$)</label>
            <input
              id="monthly-price"
              type="text"
              inputMode="decimal"
              value={monthlyPrice}
              onChange={(e) => setMonthlyPrice(e.target.value)}
              disabled={isLoading}
              aria-describedby="monthly-price-help"
              className={inputClass}
            />
            <p id="monthly-price-help" className="text-xs text-muted-foreground mt-1.5">
              Aplica-se aos novos links Pix e às novas assinaturas com cartão. Não altera links já gerados nem assinaturas já contratadas no Stripe.
            </p>
          </div>
          <Button onClick={handleSaveMonthlyPrice} disabled={updateSetting.isPending || isLoading} className="gap-2">
            <Save className="h-4 w-4" /> Salvar mensalidade
          </Button>
        </div>
        )}

        {/* QR Code Garçom */}
        <div className="glass rounded-xl p-6 max-w-lg space-y-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-primary/10">
              <QrCode className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">Acesso do Garçom</h2>
              <p className="text-sm text-muted-foreground">QR Code e link para o app do garçom</p>
            </div>
          </div>

          <div className="flex flex-col items-center gap-4 py-4">
            <div className="bg-white p-4 rounded-xl shadow-sm">
              <QRCodeSVG
                value={garcomUrl}
                size={200}
                level="H"
                includeMargin
              />
            </div>
            <p className="text-sm text-muted-foreground text-center">
              Escaneie com a câmera do celular para abrir o app
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={garcomUrl}
              readOnly
              className={cn(inputClass, "font-mono text-sm")}
            />
            <Button variant="outline" size="icon" onClick={handleCopyLink} className="shrink-0">
              {copied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        {/* Store Info */}
        <div className="glass rounded-xl p-6 max-w-lg space-y-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-primary/10">
              <Store className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">Dados do Estabelecimento</h2>
              <p className="text-sm text-muted-foreground">Nome e CNPJ exibidos no cupom</p>
            </div>
          </div>
          <div>
            <label className="text-sm font-medium text-foreground">Nome do Estabelecimento</label>
            <input
              type="text"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              placeholder="Ex: BeachServe"
              className={inputClass}
            />
          </div>
          <div>
            <label className="text-sm font-medium text-foreground">CNPJ</label>
            <input
              type="text"
              value={formatCnpj(cnpj)}
              onChange={(e) => setCnpj(e.target.value.replace(/\D/g, ""))}
              maxLength={18}
              placeholder="00.000.000/0000-00"
              className={cn(inputClass, "font-mono")}
            />
          </div>
          <Button onClick={handleSaveStore} disabled={updateSetting.isPending || isLoading} className="gap-2">
            <Save className="h-4 w-4" /> Salvar
          </Button>
        </div>

        {/* WhatsApp */}
        <div className="glass rounded-xl p-6 max-w-lg space-y-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-[#25D366]/10">
              <MessageCircle className="h-5 w-5 text-[#25D366]" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">WhatsApp para Pedidos</h2>
              <p className="text-sm text-muted-foreground">Número que receberá os pedidos</p>
            </div>
          </div>
          <div>
            <label className="text-sm font-medium text-foreground">Número do WhatsApp</label>
            <input
              type="text"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value.replace(/[^0-9]/g, ""))}
              maxLength={15}
              placeholder="5533999999999"
              className={cn(inputClass, "font-mono")}
            />
            <p className="text-xs text-muted-foreground mt-1.5">
              Formato: código do país + DDD + número (ex: 5533999799138)
            </p>
          </div>
          <Button onClick={handleSaveWhatsApp} disabled={updateSetting.isPending || isLoading} className="gap-2">
            <Save className="h-4 w-4" /> Salvar
          </Button>
        </div>

        {/* Delivery Fee */}
        <div className="glass rounded-xl p-6 max-w-lg space-y-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-primary/10">
              <Truck className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">Taxa de Entrega</h2>
              <p className="text-sm text-muted-foreground">Valor cobrado para pedidos delivery</p>
            </div>
          </div>
          <div>
            <label className="text-sm font-medium text-foreground">Valor (R$)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={deliveryFee}
              onChange={(e) => setDeliveryFee(e.target.value)}
              placeholder="5.00"
              className={inputClass}
            />
          </div>
          <Button onClick={handleSaveDeliveryFee} disabled={updateSetting.isPending || isLoading} className="gap-2">
            <Save className="h-4 w-4" /> Salvar
          </Button>
        </div>

        {/* Waiter Call Mode */}
        <div className="glass rounded-xl p-6 max-w-lg space-y-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-primary/10">
              <Bell className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">Chamado de Garçom</h2>
              <p className="text-sm text-muted-foreground">Como os chamados são direcionados</p>
            </div>
          </div>
          <div className="space-y-3">
            <label className="flex items-start gap-3 p-3 rounded-xl border border-border cursor-pointer hover:bg-muted/50 transition">
              <input
                type="radio"
                name="waiterCallMode"
                value="broadcast"
                checked={waiterCallMode === "broadcast"}
                onChange={() => setWaiterCallMode("broadcast")}
                className="mt-1"
              />
              <div>
                <p className="text-sm font-medium text-foreground">Broadcast (todos)</p>
                <p className="text-xs text-muted-foreground">O chamado aparece para todos os garçons online. Qualquer um pode atender.</p>
              </div>
            </label>
            <label className="flex items-start gap-3 p-3 rounded-xl border border-border cursor-pointer hover:bg-muted/50 transition">
              <input
                type="radio"
                name="waiterCallMode"
                value="assigned"
                checked={waiterCallMode === "assigned"}
                onChange={() => setWaiterCallMode("assigned")}
                className="mt-1"
              />
              <div>
                <p className="text-sm font-medium text-foreground">Garçom responsável</p>
                <p className="text-xs text-muted-foreground">O chamado vai para o garçom atribuído à mesa. Se não houver, vai para todos.</p>
              </div>
            </label>
          </div>
          <Button
            onClick={async () => {
              try {
                await updateSetting.mutateAsync({ key: "waiter_call_mode", value: waiterCallMode });
                toast.success("Modo de chamado atualizado!");
              } catch {
                toast.error("Erro ao salvar configuração");
              }
            }}
            disabled={updateSetting.isPending || isLoading}
            className="gap-2"
          >
            <Save className="h-4 w-4" /> Salvar
          </Button>
        </div>

        {/* Pix do caixa (QR Code) */}
        <div className="glass rounded-xl p-6 max-w-lg space-y-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-primary/10">
              <QrCode className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">Pix do caixa</h2>
              <p className="text-sm text-muted-foreground">Chave que recebe o Pix pelo QR Code mostrado no PDV</p>
            </div>
          </div>
          <div className="space-y-2">
            <label htmlFor="pix-key" className="text-sm font-medium text-foreground">Chave Pix</label>
            <input
              id="pix-key"
              type="text"
              value={pixKey}
              onChange={(e) => setPixKey(e.target.value)}
              placeholder="CPF, CNPJ, e-mail, +55 celular ou chave aleatória"
              maxLength={80}
              className="w-full bg-secondary border border-border rounded-xl px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            <p className="text-xs text-muted-foreground">
              Se a chave for celular, escreva com +55 na frente (ex.: +5511999887766). Deixe vazio para desligar o QR Code no caixa.
            </p>
          </div>
          <Button
            onClick={async () => {
              const key = normalizePixKey(pixKey);
              if (pixKey.trim() && !key) {
                toast.error("Chave Pix inválida. Use CPF, CNPJ, e-mail, celular com +55 ou chave aleatória.");
                return;
              }
              try {
                await updateSetting.mutateAsync({ key: "pix_key", value: key });
                setPixKey(key);
                toast.success("Chave Pix salva!");
              } catch {
                toast.error("Erro ao salvar a chave Pix");
              }
            }}
            disabled={updateSetting.isPending || isLoading}
            className="gap-2"
          >
            <Save className="h-4 w-4" /> Salvar chave Pix
          </Button>
        </div>

        {/* Pix (InfinitePay) */}
        <div className="glass rounded-xl p-6 max-w-lg space-y-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-primary/10">
              <QrCode className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">Pix (InfinitePay)</h2>
              <p className="text-sm text-muted-foreground">Conta que recebe o Pix da conta da mesa e dos pedidos</p>
            </div>
          </div>
          <div className="space-y-2">
            <label htmlFor="pix-tag" className="text-sm font-medium text-foreground">InfiniteTag</label>
            <input
              id="pix-tag"
              type="text"
              value={pixTag}
              onChange={(e) => setPixTag(e.target.value)}
              placeholder="seu-restaurante"
              maxLength={60}
              className="w-full bg-secondary border border-border rounded-xl px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            <p className="text-xs text-muted-foreground">
              É o nome com $ no aplicativo InfinitePay. Ative também o Checkout Integrado em Vendas → Checkout → Configurações. Deixe vazio para desligar o Pix.
            </p>
          </div>
          <Button
            onClick={async () => {
              try {
                await updateSetting.mutateAsync({ key: "infinitepay_handle", value: pixTag.trim().replace(/^\$/, "") });
                toast.success("Pix salvo!");
              } catch {
                toast.error("Erro ao salvar o Pix");
              }
            }}
            disabled={updateSetting.isPending || isLoading}
            className="gap-2"
          >
            <Save className="h-4 w-4" /> Salvar
          </Button>
        </div>

        {/* Stripe */}
        <div className="glass rounded-xl p-6 max-w-lg space-y-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-[#635BFF]/10">
              <CreditCard className="h-5 w-5 text-[#635BFF]" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">Pagamento Online (Stripe)</h2>
              <p className="text-sm text-muted-foreground">Configure o webhook para receber confirmações de pagamento</p>
            </div>
          </div>

          <div className="bg-secondary/50 rounded-xl p-4 space-y-2">
            <p className="text-sm font-medium text-foreground">URL do Webhook</p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={`https://ypkastyxedywwktzobwk.supabase.co/functions/v1/stripe-webhook`}
                readOnly
                className={cn(inputClass, "font-mono text-xs")}
              />
              <Button
                variant="outline"
                size="icon"
                className="shrink-0"
                onClick={() => {
                  navigator.clipboard.writeText("https://ypkastyxedywwktzobwk.supabase.co/functions/v1/stripe-webhook");
                  toast.success("URL copiada!");
                }}
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Cole esta URL no <a href="https://dashboard.stripe.com/test/webhooks" target="_blank" rel="noopener noreferrer" className="text-primary underline">painel do Stripe → Webhooks</a>.
              Eventos: <code className="bg-background px-1 rounded text-xs">checkout.session.completed</code> e <code className="bg-background px-1 rounded text-xs">checkout.session.async_payment_succeeded</code>
            </p>
          </div>

          <div>
            <label className="text-sm font-medium text-foreground">Webhook Signing Secret</label>
            <input
              type="password"
              value={stripeWebhookSecret}
              onChange={(e) => setStripeWebhookSecret(e.target.value)}
              placeholder="whsec_..."
              maxLength={200}
              className={cn(inputClass, "font-mono")}
            />
            <p className="text-xs text-muted-foreground mt-1.5">
              Encontre em Stripe → Webhooks → Signing secret. {getSetting("stripe_webhook_secret_masked") && "✅ Já configurado"}
            </p>
          </div>

          <Button
            onClick={async () => {
              const secret = stripeWebhookSecret.trim();
              if (!secret || !secret.startsWith("whsec_")) {
                toast.error("Secret inválido. Deve começar com 'whsec_'");
                return;
              }
              try {
                // Save masked version to app_settings for UI indicator
                await updateSetting.mutateAsync({
                  key: "stripe_webhook_secret_masked",
                  value: `${secret.slice(0, 10)}...${secret.slice(-4)}`,
                });

                // Save actual secret via edge function
                const { error } = await (await import("@/integrations/supabase/client")).supabase.functions.invoke("save-stripe-secret", {
                  body: { secret },
                });
                if (error) throw error;

                setStripeWebhookSecret("");
                toast.success("Webhook secret salvo com segurança!");
              } catch {
                toast.error("Erro ao salvar webhook secret");
              }
            }}
            disabled={updateSetting.isPending || isLoading || !stripeWebhookSecret.trim()}
            className="gap-2"
          >
            <Save className="h-4 w-4" /> Salvar Secret
          </Button>
        </div>
      </motion.div>
    </AppLayout>
  );
}

function cn(...classes: (string | undefined | false)[]) {
  return classes.filter(Boolean).join(" ");
}
