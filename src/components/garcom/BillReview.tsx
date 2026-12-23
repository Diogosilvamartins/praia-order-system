import type { DbOrder } from "@/hooks/use-orders";
import type { TableBill } from "@/hooks/use-table-bill";
import { serviceFee } from "@/lib/order-rules";

export default function BillReview({ orders, feePercent, bill }: { orders: DbOrder[]; feePercent: number; bill?: TableBill }) {
  const consumption = orders.filter((order) => order.status !== "cancelado");
  const subtotal = consumption.reduce((sum, order) => sum + Number(order.total), 0);
  const fee = serviceFee(subtotal, feePercent);
  const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  return (
    <section aria-label="Consumo para conferência" className="space-y-4">
      <p className="text-sm text-muted-foreground">Confira os itens e valores junto ao cliente antes de encerrar a mesa. Esta conferência não confirma pagamento.</p>
      {bill && bill.guests.length > 0 && <div className="bg-card border border-border rounded-xl p-4 space-y-2"><h2 className="font-semibold">Conferência por pessoa</h2>{bill.guests.map((g) => <div key={g.id} className="flex justify-between gap-3 text-sm"><span>{g.name}</span><span>{money(g.total_cents / 100)} · {g.paid_cents >= g.total_cents && g.total_cents > 0 ? "Pago" : g.pending ? "Em andamento" : "A pagar"}</span></div>)}</div>}
      {consumption.length === 0 ? <p>Nenhum consumo registrado nesta mesa.</p> : consumption.map((order) => (
        <div key={order.id} className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-semibold">Pedido #{order.order_number}</h2>
          {order.order_items.map((item) => (
            <div key={item.id} className="flex justify-between gap-4 text-sm">
              <div>
                <p>{item.quantity}x {item.menu_items?.name || "Item"}</p>
                <p className="text-xs text-muted-foreground">Unitário: {money(Number(item.unit_price))}</p>
                {item.notes && <p className="text-xs text-muted-foreground">Observação: {item.notes}</p>}
              </div>
              <span className="font-medium whitespace-nowrap">{money(Number(item.unit_price) * item.quantity)}</span>
            </div>
          ))}
        </div>
      ))}
      <div className="bg-primary/5 border border-primary/20 rounded-xl p-4 space-y-2">
        <div className="flex justify-between"><span>Consumo</span><span>{money(subtotal)}</span></div>
        {fee > 0 && <div className="flex justify-between text-sm"><span>Taxa de serviço ({feePercent}%)</span><span>{money(fee)}</span></div>}
        <div className="flex justify-between border-t border-border pt-2 font-bold"><span>Total para conferência</span><span>{money(subtotal + fee)}</span></div>
      </div>
    </section>
  );
}