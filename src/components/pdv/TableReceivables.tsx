import { useMemo } from "react";
import { Armchair, Receipt } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useOrders } from "@/hooks/use-orders";
import { useTables } from "@/hooks/use-tables";
import { getTableReceivables } from "@/lib/table-receivables";
import { cn } from "@/lib/utils";

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const statusLabels: Record<string, string> = {
  free: "Livre",
  occupied: "Ocupada",
  reserved: "Reservada",
  bill_requested: "Conta pedida",
};

export function TableReceivables() {
  const { tables, isLoading: tablesLoading } = useTables();
  const { orders, isLoading: ordersLoading } = useOrders({ muted: true });

  const receivables = useMemo(() => getTableReceivables(tables, orders), [tables, orders]);
  const totalReceivable = receivables.reduce((sum, item) => sum + item.total, 0);
  const isLoading = tablesLoading || ordersLoading;

  return (
    <section className="glass rounded-xl p-4 sm:p-5 space-y-4" aria-labelledby="table-receivables-title">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-primary/10">
            <Receipt className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h2 id="table-receivables-title" className="font-semibold text-foreground">
              Mesas e valores a receber
            </h2>
            <p className="text-sm text-muted-foreground">Pedidos em aberto em cada mesa</p>
          </div>
        </div>
        {!isLoading && (
          <div className="rounded-lg bg-primary/10 px-4 py-2 sm:text-right">
            <p className="text-xs text-muted-foreground">Total geral a receber</p>
            <p className="text-lg font-bold text-primary">{currency.format(totalReceivable)}</p>
          </div>
        )}
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando mesas e valores...</p>
      ) : receivables.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma mesa cadastrada.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {receivables.map(({ table, total, orderCount }) => (
            <article key={table.id} className="rounded-xl border border-border bg-card p-3 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Armchair className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <h3 className="truncate font-medium text-foreground">{table.name}</h3>
                </div>
                <Badge variant={table.status === "bill_requested" ? "destructive" : "secondary"}>
                  {statusLabels[table.status] || table.status}
                </Badge>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Valor a receber</p>
                <p
                  className={cn(
                    "text-xl font-bold",
                    total > 0 ? "text-primary" : "text-muted-foreground"
                  )}
                  aria-label={`Valor a receber da ${table.name}`}
                >
                  {currency.format(total)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {orderCount === 0
                    ? "Nenhum pedido em aberto"
                    : `${orderCount} ${orderCount === 1 ? "pedido em aberto" : "pedidos em aberto"}`}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
