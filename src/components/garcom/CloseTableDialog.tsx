import { hasGuestBalance } from "@/lib/bill-split";
import { useTableBill } from "@/hooks/use-table-bill";
import { serviceFee } from "@/lib/order-rules";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Receipt, Users, X } from "lucide-react";
import { MercadoPagoOrderPay } from "@/components/MercadoPagoOrderPay";
import { usePaymentMethods } from "@/hooks/use-payment-methods";
import { useTenant } from "@/hooks/useTenant";
import { DbOrder } from "@/hooks/use-orders";

type Props = {
  table: { id: string; name: string; current_order_id: string | null };
  order: DbOrder | undefined;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  loading: boolean;
};

export default function CloseTableDialog({ table, order, onClose, onConfirm, loading }: Props) {
  const { data: bill, isLoading: billLoading } = useTableBill(table.id);
  const divided = (bill?.guests.length ?? 0) > 1 || !!bill?.guests.some((g) => g.paid_cents > 0 || g.pending);
  const outstanding = divided && hasGuestBalance(bill?.guests ?? []);
  const [splitCount, setSplitCount] = useState(1);
  const { pix: onlineEnabled } = usePaymentMethods();
  const { activeTenant } = useTenant();

  const consumed = order ? Number(order.total) : 0;
  const feePercent = activeTenant?.service_fee_percent ?? 0;
  const fee = serviceFee(consumed, feePercent);
  const total = consumed + fee;
  const perPerson = splitCount > 1 ? total / splitCount : total;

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

        {divided && <div className="space-y-2"><p className="text-sm">Conta dividida: cada cliente paga sua parte pelo módulo da mesa.</p>{bill?.guests.map((g) => <p key={g.id} className="text-sm flex justify-between"><span>{g.name}</span><span>R$ {(g.total_cents / 100).toFixed(2)} · {g.paid_cents >= g.total_cents && g.total_cents > 0 ? "Pago" : "A pagar"}</span></p>)}</div>}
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
          {onlineEnabled && !divided && !billLoading && (
            <MercadoPagoOrderPay
              staff
              buttonClassName="w-full"
              disabled={loading || !order || order.order_items.length === 0}
              buildBody={() => (order ? { kind: "mesa", orderIds: [order.id] } : null)}
              // Pix confirmado pelo Mercado Pago: a mesa é encerrada sozinha
              onPaid={() => { void onConfirm(); }}
            />
          )}
          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              className="flex-1 gap-2"
              onClick={onConfirm}
              disabled={loading || billLoading || outstanding}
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
