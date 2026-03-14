import { useState } from "react";
import { motion } from "framer-motion";
import { AppLayout } from "@/components/AppLayout";
import { useOrders } from "@/hooks/use-orders";
import { cn } from "@/lib/utils";
import { Clock, GlassWater, CheckCircle, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";

type StatusKey = "novo" | "preparando" | "pronto";

const statusConfig: Record<StatusKey, { label: string; color: string; icon: typeof Clock }> = {
  novo: { label: "Novo", color: "bg-sun/20 text-foreground border-sun/30", icon: Clock },
  preparando: { label: "Preparando", color: "bg-ocean-light/20 text-ocean-dark border-ocean-light/30", icon: GlassWater },
  pronto: { label: "Pronto", color: "bg-seafoam/20 text-foreground border-seafoam/30", icon: CheckCircle },
};

export default function Balcao() {
  const [soundMuted, setSoundMuted] = useState(() => localStorage.getItem("balcao-muted") === "true");
  const { orders, updateOrderStatus, isLoading } = useOrders({ muted: soundMuted });
  const [filter, setFilter] = useState<StatusKey | "todos">("todos");

  const toggleMute = () => {
    setSoundMuted((prev) => {
      const next = !prev;
      localStorage.setItem("balcao-muted", String(next));
      return next;
    });
  };

  // Filter orders that have at least one "balcao" item and are active
  const balcaoOrders = orders
    .filter((o) => o.status !== "entregue" && o.status !== "cancelado")
    .filter((o) =>
      o.order_items?.some(
        (oi) => (oi.menu_items as any)?.preparation_area === "balcao" || 
                ["bebidas", "drinks", "sobremesas", "sorvetes", "doces", "bolos"].includes((oi.menu_items as any)?.category)
      )
    )
    .map((o) => ({
      ...o,
      order_items: o.order_items?.filter(
        (oi) => (oi.menu_items as any)?.preparation_area === "balcao" ||
                ["bebidas", "drinks", "sobremesas", "sorvetes", "doces", "bolos"].includes((oi.menu_items as any)?.category)
      ),
    }));

  const filtered = filter === "todos" ? balcaoOrders : balcaoOrders.filter((o) => o.status === filter);

  const timeSince = (dateStr: string) => {
    const mins = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000);
    if (mins < 1) return "agora";
    if (mins < 60) return `${mins}min`;
    return `${Math.floor(mins / 60)}h ${mins % 60}min`;
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-display font-bold text-foreground">Balcão</h1>
            <p className="text-muted-foreground mt-1">Bebidas e itens do balcão 🍹</p>
          </div>
          <Button
            variant="outline"
            size="icon"
            onClick={toggleMute}
            title={soundMuted ? "Ativar som" : "Silenciar"}
            className={cn(soundMuted && "text-muted-foreground")}
          >
            {soundMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </Button>
        </div>

        <div className="flex gap-2 flex-wrap">
          {[
            { key: "todos" as const, label: "Todos" },
            { key: "novo" as const, label: "Novos" },
            { key: "preparando" as const, label: "Preparando" },
            { key: "pronto" as const, label: "Prontos" },
          ].map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                "px-4 py-2 rounded-full text-sm font-medium transition-all",
                filter === f.key
                  ? "bg-primary text-primary-foreground shadow-md"
                  : "bg-card text-muted-foreground hover:bg-secondary border border-border"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <p className="text-muted-foreground">Carregando...</p>
        ) : (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.length === 0 && (
              <div className="col-span-full text-center py-12 text-muted-foreground">
                Nenhum pedido de balcão no momento 🍹
              </div>
            )}
            {filtered.map((order) => {
              const config = statusConfig[order.status as StatusKey] || statusConfig.novo;
              const StatusIcon = config.icon;
              return (
                <motion.div
                  key={order.id}
                  layout
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className={cn("rounded-xl p-4 border-2", config.color)}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <StatusIcon className="h-5 w-5" />
                      <span className="font-bold text-lg">#{order.order_number}</span>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-medium">{order.table_name}</p>
                      <p className="text-xs text-muted-foreground">{timeSince(order.created_at)}</p>
                    </div>
                  </div>

                  <div className="space-y-1 mb-4">
                    {order.order_items?.map((oi) => (
                      <div key={oi.id} className="flex items-center gap-2 text-sm">
                        <span className="font-bold text-primary">{oi.quantity}x</span>
                        <span className="text-foreground">{oi.menu_items?.name}</span>
                      </div>
                    ))}
                  </div>

                  {order.status === "novo" && (
                    <Button
                      variant="ocean"
                      size="sm"
                      className="w-full"
                      onClick={() => updateOrderStatus.mutate({ orderId: order.id, status: "preparando" })}
                    >
                      Iniciar Preparo
                    </Button>
                  )}
                  {order.status === "preparando" && (
                    <Button
                      variant="default"
                      size="sm"
                      className="w-full"
                      onClick={() => updateOrderStatus.mutate({ orderId: order.id, status: "pronto" })}
                    >
                      ✅ Marcar como Pronto
                    </Button>
                  )}
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </div>
    </AppLayout>
  );
}
