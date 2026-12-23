import { useTenant } from "@/hooks/useTenant";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { AppLayout } from "@/components/AppLayout";
import { EstablishmentSettings } from "@/components/EstablishmentSettings";
import { useAppSettings } from "@/hooks/use-app-settings";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Save, Truck, QrCode, Copy, Check, Bell, CreditCard } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useQueryClient } from "@tanstack/react-query";
import { useUserRoles } from "@/hooks/useUserRoles";
import { getMonthlyPriceCents, MONTHLY_PRICE_SETTING, parseMonthlyPrice } from "../../supabase/functions/subscription/rules";

export default function Configuracoes() {
  const { getSetting, updateSetting, isLoading } = useAppSettings();
  const { isOwner } = useUserRoles();
  const { tenantRole } = useTenant();
  const queryClient = useQueryClient();
  const [monthlyPrice, setMonthlyPrice] = useState("");
  const savedMonthlyPrice = getSetting(MONTHLY_PRICE_SETTING);
  useEffect(() => {
    if (!isLoading) setMonthlyPrice((getMonthlyPriceCents(savedMonthlyPrice) / 100).toFixed(2).replace(".", ","));
  }, [savedMonthlyPrice, isLoading]);
  const [deliveryFee, setDeliveryFee] = useState("");
  const [copied, setCopied] = useState(false);
  const [waiterCallMode, setWaiterCallMode] = useState("broadcast");

  const garcomUrl = `${window.location.origin}/garcom`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(garcomUrl);
    setCopied(true);
    toast.success("Link copiado!");
    setTimeout(() => setCopied(false), 2000);
  };
  useEffect(() => {
    const savedFee = getSetting("delivery_fee");
    if (savedFee) setDeliveryFee(savedFee);
    const savedMode = getSetting("waiter_call_mode");
    if (savedMode) setWaiterCallMode(savedMode);
  }, [getSetting("delivery_fee"), getSetting("waiter_call_mode")]);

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

        <EstablishmentSettings />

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


        {/* Meios de pagamento */}
        {tenantRole === "owner" && (
          <div className="glass rounded-xl p-6 max-w-lg space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-primary/10">
                <CreditCard className="h-5 w-5 text-primary" />
              </div>
              <div>
                <h2 className="font-semibold text-foreground">Meios de Pagamento</h2>
                <p className="text-sm text-muted-foreground">Pix (InfinitePay), cartão (Stripe) e pagamento presencial deste estabelecimento</p>
              </div>
            </div>
            <Button asChild className="gap-2">
              <Link to="/settings/payments">Configurar meios de pagamento</Link>
            </Button>
          </div>
        )}
      </motion.div>
    </AppLayout>
  );
}

function cn(...classes: (string | undefined | false)[]) {
  return classes.filter(Boolean).join(" ");
}
