import { motion } from "framer-motion";
import { AppLayout } from "@/components/AppLayout";
import { useOrders } from "@/hooks/use-orders";
import { useTables } from "@/hooks/use-tables";
import { cn } from "@/lib/utils";
import { CheckCircle, Truck, Clock, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Entregas() {
  const { orders, updateOrderStatus, isLoading } = useOrders({ muted: true });
  const { tables, updateTable } = useTables();

  // Show orders that are "pronto" (ready for delivery) or recently delivered
  const readyOrders = orders.filter((o) => o.status === "pronto");
  const recentDelivered = orders
    .filter((o) => o.status === "entregue")
    .slice(0, 10);

  const timeSince = (dateStr: string) => {
    const mins = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000);
    if (mins < 1) return "agora";
    if (mins < 60) return `${mins}min`;
    return `${Math.floor(mins / 60)}h ${mins % 60}min`;
  };

  const handleDeliver = async (orderId: string) => {
    await updateOrderStatus.mutateAsync({ orderId, status: "entregue" });
    // Free linked table
    const linkedTable = tables.find((t) => t.current_order_id === orderId);
    if (linkedTable) {
      await updateTable.mutateAsync({
        id: linkedTable.id,
        status: "free",
        current_order_id: null,
      });
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-display font-bold text-foreground">Entregas</h1>
          <p className="text-muted-foreground mt-1">Pedidos prontos para entregar 🏃</p>
        </div>

        {isLoading ? (
          <p className="text-muted-foreground">Carregando...</p>
        ) : (
          <>
            {/* Ready for delivery */}
            <div>
              <h2 className="text-sm font-semibold text-muted-foreground mb-3 flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-seafoam" />
                Prontos para Entrega ({readyOrders.length})
              </h2>
              {readyOrders.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground bg-card rounded-xl border border-border">
                  Nenhum pedido aguardando entrega 🏖️
                </div>
              ) : (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {readyOrders.map((order) => (
                    <motion.div
                      key={order.id}
                      layout
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="rounded-xl p-4 border-2 bg-seafoam/10 border-seafoam/30"
                    >
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <CheckCircle className="h-5 w-5 text-seafoam" />
                          <span className="font-bold text-lg text-foreground">#{order.order_number}</span>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-foreground">{order.table_name}</p>
                          <p className="text-xs text-muted-foreground">
                            <Clock className="inline h-3 w-3 mr-0.5" />
                            {timeSince(order.created_at)}
                          </p>
                        </div>
                      </div>

                      {order.customer_name && (
                        <p className="text-sm text-muted-foreground mb-1">👤 {order.customer_name}</p>
                      )}

                      {order.order_type === "delivery" && order.delivery_address && (
                        <p className="text-xs text-muted-foreground mb-2 flex items-start gap-1">
                          <MapPin className="h-3 w-3 mt-0.5 shrink-0" />
                          {order.delivery_address}
                        </p>
                      )}

                      <div className="space-y-1 mb-4">
                        {order.order_items?.map((oi) => (
                          <div key={oi.id} className="flex items-center gap-2 text-sm">
                            <span className="font-bold">{oi.quantity}x</span>
                            <span className="text-foreground">{oi.menu_items?.name}</span>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="font-bold text-foreground">R$ {Number(order.total).toFixed(2)}</span>
                        <Button
                          variant="ocean"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => handleDeliver(order.id)}
                        >
                          <Truck className="h-4 w-4" />
                          Entregue
                        </Button>
                      </div>
                    </motion.div>
                  ))}
                </motion.div>
              )}
            </div>

            {/* Recently delivered */}
            {recentDelivered.length > 0 && (
              <div>
                <h2 className="text-sm font-semibold text-muted-foreground mb-3 flex items-center gap-2">
                  <Truck className="h-4 w-4" />
                  Entregues Recentemente
                </h2>
                <div className="space-y-2">
                  {recentDelivered.map((order) => (
                    <div
                      key={order.id}
                      className="flex items-center justify-between p-3 rounded-lg bg-muted/50 border border-border"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-bold text-muted-foreground">#{order.order_number}</span>
                        <span className="text-sm text-muted-foreground">{order.table_name}</span>
                      </div>
                      <span className="text-sm text-muted-foreground">R$ {Number(order.total).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}
