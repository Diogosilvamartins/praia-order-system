import { serviceFee } from "@/lib/order-rules";
import { openPayTab, goToPay, closePayTab } from "@/lib/pay-tab";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Receipt, Users, X, CreditCard, Loader2, QrCode } from "lucide-react";
import { startPix } from "@/lib/pix";
import { usePaymentMethods } from "@/hooks/use-payment-methods";
import { useTenant } from "@/hooks/useTenant";
import { DbOrder } from "@/hooks/use-orders";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type Props = {
  table: { id: string; name: string; current_order_id: string | null };
  order: DbOrder | undefined;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  loading: boolean;
};

export default function CloseTableDialog({ table, order, onClose, onConfirm, loading }: Props) {
  const [splitCount, setSplitCount] = useState(1);
  const [stripeLoading, setStripeLoading] = useState(false);
  const [pixLoading, setPixLoading] = useState(false);
  const { pix: pixEnabled, card: cardEnabled } = usePaymentMethods();
  const { tenantId, activeTenant } = useTenant();

  const handlePix = async () => {
    if (!order) return toast.error("Nenhum item no pedido");
    setPixLoading(true);
    await startPix("infinitepay", { action: "checkout", kind: "mesa", orderIds: [order.id] });
    setPixLoading(false);
  };

  const consumed = order ? Number(order.total) : 0;
  const feePercent = activeTenant?.service_fee_percent ?? 0;
  const fee = serviceFee(consumed, feePercent);
  const total = consumed + fee;
  const perPerson = splitCount > 1 ? total / splitCount : total;

  const handleStripeCheckout = async () => {
    if (!order || order.order_items.length === 0) {
      toast.error("Nenhum item no pedido");
      return;
    }

    const payTab = openPayTab();
    setStripeLoading(true);
    try {
      const items = order.order_items.map((item) => ({
        id: item.menu_item_id,
        name: item.menu_items.name,
        price: item.unit_price,
        quantity: item.quantity,
      }));

      const { data, error } = await supabase.functions.invoke("create-checkout", {
        body: {
          items,
          customerName: order.customer_name || "",
          customerPhone: order.customer_phone || "",
          tableName: table.name,
          orderType: "mesa",
          tenantId,
          tableBill: true,
        },
      });

      if (error) throw error;
      if (data?.url) {
        goToPay(payTab, data.url);
      } else {
        throw new Error("URL de checkout não retornada");
      }
    } catch (err: any) {
      closePayTab(payTab);
      console.error("Stripe checkout error:", err);
      toast.error("Erro ao abrir pagamento online");
    } finally {
      setStripeLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="w-full max-w-sm bg-card rounded-t-2xl sm:rounded-2xl p-5 space-y-4 animate-in slide-in-from-bottom-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-bold text-foreground">Encerrar {table.name}</h2>
          </div>
          <button onClick={onClose} className="p-1 rounded-full hover:bg-muted transition-colors">
            <X className="h-5 w-5 text-muted-foreground" />
          </button>
        </div>

        {/* Order items */}
        {order && order.order_items.length > 0 && (
          <div className="max-h-40 overflow-y-auto space-y-1 border border-border rounded-xl p-3 bg-background">
            {order.order_items.map((item) => (
              <div key={item.id} className="flex justify-between text-sm">
                <span className="text-foreground">
                  {item.quantity}x {item.menu_items.name}
                </span>
                <span className="text-muted-foreground">
                  R$ {(item.unit_price * item.quantity).toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Total */}
        {fee > 0 && (
          <div className="space-y-1 border-t border-border pt-2 text-sm text-muted-foreground">
            <div className="flex justify-between"><span>Consumo</span><span>R$ {consumed.toFixed(2)}</span></div>
            <div className="flex justify-between"><span>Taxa de serviço ({feePercent}%)</span><span>R$ {fee.toFixed(2)}</span></div>
          </div>
        )}
        <div className="flex items-center justify-between py-2 border-t border-border">
          <span className="text-base font-bold text-foreground">Total</span>
          <span className="text-xl font-bold text-primary">R$ {total.toFixed(2)}</span>
        </div>

        {/* Split bill */}
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Users className="h-4 w-4 text-muted-foreground" />
            Dividir a conta
          </label>
          <div className="flex items-center gap-3">
            <Button
              size="icon"
              variant="outline"
              className="h-9 w-9"
              onClick={() => setSplitCount((c) => Math.max(1, c - 1))}
              disabled={splitCount <= 1}
            >
              -
            </Button>
            <Input
              type="number"
              min={1}
              max={99}
              value={splitCount}
              onChange={(e) => {
                const v = parseInt(e.target.value);
                if (v > 0 && v <= 99) setSplitCount(v);
              }}
              className="w-16 h-9 text-center font-bold"
            />
            <Button
              size="icon"
              variant="outline"
              className="h-9 w-9"
              onClick={() => setSplitCount((c) => Math.min(99, c + 1))}
            >
              +
            </Button>
            <span className="text-sm text-muted-foreground">
              {splitCount > 1 ? "pessoas" : "pessoa"}
            </span>
          </div>
          {splitCount > 1 && (
            <p className="text-sm font-semibold text-primary">
              R$ {perPerson.toFixed(2)} por pessoa
            </p>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-3 pt-1">
          {cardEnabled && <Button
            className="w-full gap-2"
            onClick={handleStripeCheckout}
            disabled={stripeLoading || loading}
          >
            {stripeLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CreditCard className="h-4 w-4" />
            )}
            {stripeLoading ? "Abrindo pagamento..." : "Pagar Online (Stripe)"}
          </Button>}
          {pixEnabled && (
            <Button variant="outline" className="w-full gap-2" onClick={handlePix} disabled={pixLoading || stripeLoading || loading}>
              {pixLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
              {pixLoading ? "Abrindo Pix..." : "Pagar com Pix"}
            </Button>
          )}
          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              className="flex-1 gap-2"
              onClick={onConfirm}
              disabled={loading || stripeLoading}
            >
              <Receipt className="h-4 w-4" />
              {loading ? "Encerrando..." : "Encerrar (Caixa)"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
