import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AppLayout } from "@/components/AppLayout";
import { useOrders } from "@/hooks/use-orders";
import { useIngredients } from "@/hooks/use-ingredients";
import { supabase } from "@/integrations/supabase/client";
import { toast as sonnerToast } from "sonner";
import { cn } from "@/lib/utils";
import { Clock, ChefHat, CheckCircle, Truck, XCircle, MapPin, Volume2, VolumeX, AlertTriangle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isItemForPreparationArea } from "@/lib/preparation";

type StatusKey = "novo" | "preparando" | "pronto" | "entregue" | "cancelado";
const statusFlow: StatusKey[] = ["novo", "preparando", "pronto", "entregue"];

const statusConfig: Record<StatusKey, { label: string; color: string; icon: typeof Clock }> = {
  novo: { label: "Novo", color: "bg-sun/20 text-foreground border-sun/30", icon: Clock },
  preparando: { label: "Preparando", color: "bg-ocean-light/20 text-ocean-dark border-ocean-light/30", icon: ChefHat },
  pronto: { label: "Pronto", color: "bg-seafoam/20 text-foreground border-seafoam/30", icon: CheckCircle },
  entregue: { label: "Entregue", color: "bg-muted text-muted-foreground border-border", icon: Truck },
  cancelado: { label: "Cancelado", color: "bg-destructive/10 text-destructive border-destructive/20", icon: XCircle },
};

const filters: { key: StatusKey | "todos"; label: string }[] = [
  { key: "todos", label: "Todos" },
  { key: "novo", label: "Novos" },
  { key: "preparando", label: "Preparando" },
  { key: "pronto", label: "Prontos" },
  { key: "entregue", label: "Entregues" },
];

export default function Pedidos() {
  const [soundMuted, setSoundMuted] = useState(() => localStorage.getItem("pedidos-muted") === "true");
  const { orders, updateOrderStatus, isLoading } = useOrders({ muted: soundMuted });
  
  const { ingredients } = useIngredients();
  const [filter, setFilter] = useState<StatusKey | "todos">("todos");
  const [alertDismissed, setAlertDismissed] = useState(false);
  const readyEventKeys = useRef<Set<string>>(new Set());

  const playReadyBeep = useCallback(async () => {
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass) return;

      const ctx = new AudioContextClass();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }

      const playTone = (freq: number, start: number, dur: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = freq;
        osc.type = "sine";
        gain.gain.setValueAtTime(0.3, ctx.currentTime + start);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + start + dur);
        osc.start(ctx.currentTime + start);
        osc.stop(ctx.currentTime + start + dur);
      };

      playTone(523, 0, 0.15);
      playTone(659, 0.15, 0.15);
      playTone(784, 0.3, 0.25);
    } catch (error) {
      console.warn("Falha ao tocar beep de pedido pronto", error);
    }
  }, []);

  useEffect(() => {
    const channel = supabase
      .channel("pedidos-ready-alerts")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "orders" },
        (payload) => {
          const previousOrder = payload.old as { status?: string };
          const updatedOrder = payload.new as {
            id: string;
            updated_at?: string;
            status?: string;
            order_number?: number;
            table_name?: string;
          };

          if (updatedOrder.status !== "pronto" || previousOrder.status === "pronto") return;

          const eventKey = `${updatedOrder.id}:${updatedOrder.updated_at ?? "no-updated-at"}`;
          if (readyEventKeys.current.has(eventKey)) return;

          readyEventKeys.current.add(eventKey);
          if (readyEventKeys.current.size > 80) {
            const firstKey = readyEventKeys.current.values().next().value;
            if (firstKey) readyEventKeys.current.delete(firstKey);
          }

          void playReadyBeep();
          if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
          sonnerToast.success(
            `🍽️ Pedido #${updatedOrder.order_number ?? "-"} PRONTO! (${updatedOrder.table_name ?? "Mesa"})`,
            { duration: 8000 }
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [playReadyBeep]);

  const criticalIngredients = ingredients.filter((i) => i.stock_quantity <= 0);
  const lowIngredients = ingredients.filter((i) => i.stock_quantity > 0 && i.stock_quantity <= i.min_stock);

  const toggleMute = () => {
    setSoundMuted((prev) => {
      const next = !prev;
      localStorage.setItem("pedidos-muted", String(next));
      return next;
    });
  };

  const filtered = filter === "todos" ? orders : orders.filter((o) => o.status === filter);

  const advanceStatus = async (orderId: string, currentStatus: StatusKey) => {
    const idx = statusFlow.indexOf(currentStatus);
    if (idx < statusFlow.length - 1) {
      const nextStatus = statusFlow[idx + 1];
      await updateOrderStatus.mutateAsync({ orderId, status: nextStatus });
    }
  };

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
            <h1 className="text-3xl font-display font-bold text-foreground">Pedidos</h1>
            <p className="text-muted-foreground mt-1">Acompanhe e gerencie os pedidos 📋</p>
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

        {/* Stock alerts */}
        <AnimatePresence>
          {!alertDismissed && (criticalIngredients.length > 0 || lowIngredients.length > 0) && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className={cn(
                "rounded-xl border p-4 flex items-start gap-3",
                criticalIngredients.length > 0
                  ? "bg-destructive/10 border-destructive/30"
                  : "bg-yellow-500/10 border-yellow-500/30"
              )}
            >
              <AlertTriangle className={cn("h-5 w-5 mt-0.5 shrink-0", criticalIngredients.length > 0 ? "text-destructive" : "text-yellow-500")} />
              <div className="flex-1 min-w-0">
                {criticalIngredients.length > 0 && (
                  <div>
                    <p className="text-sm font-semibold text-destructive">Estoque esgotado:</p>
                    <p className="text-sm text-muted-foreground">
                      {criticalIngredients.map((i) => `${i.name} (${Number(i.stock_quantity).toFixed(1)} ${i.unit})`).join(", ")}
                    </p>
                  </div>
                )}
                {lowIngredients.length > 0 && (
                  <div className={criticalIngredients.length > 0 ? "mt-2" : ""}>
                    <p className="text-sm font-semibold text-yellow-600">Estoque baixo:</p>
                    <p className="text-sm text-muted-foreground">
                      {lowIngredients.map((i) => `${i.name} (${Number(i.stock_quantity).toFixed(1)} ${i.unit})`).join(", ")}
                    </p>
                  </div>
                )}
              </div>
              <button onClick={() => setAlertDismissed(true)} className="p-1 rounded hover:bg-secondary transition text-muted-foreground">
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex gap-2 flex-wrap">
          {filters.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                "px-4 py-2 rounded-full text-sm font-medium transition-all duration-200",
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
          <p className="text-muted-foreground">Carregando pedidos...</p>
        ) : (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
            {filtered.length === 0 && (
              <div className="text-center py-12 text-muted-foreground">
                Nenhum pedido encontrado 🏖️
              </div>
            )}
            {filtered.map((order) => {
              const config = statusConfig[order.status];
              const StatusIcon = config.icon;
              return (
                <motion.div
                  key={order.id}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={cn("glass rounded-xl p-5 border", config.color.split(" ").pop())}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className={cn("p-2 rounded-lg", config.color)}>
                        <StatusIcon className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-foreground">#{order.order_number}</span>
                          <span className="text-muted-foreground">•</span>
                          <span className="font-medium text-foreground">{order.table_name}</span>
                          {order.order_type === "delivery" && (
                            <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-medium flex items-center gap-1">
                              <MapPin className="h-3 w-3" /> Delivery
                            </span>
                          )}
                        </div>
                        {order.customer_name && (
                          <p className="text-sm text-muted-foreground">👤 {order.customer_name}</p>
                        )}
                        <p className="text-sm text-muted-foreground mt-0.5">
                          <Clock className="inline h-3 w-3 mr-1" />
                          {timeSince(order.created_at)} atrás
                        </p>
                        {order.order_type === "delivery" && order.delivery_address && (
                          <p className="text-xs text-muted-foreground mt-1">
                            📍 {order.delivery_address}{order.delivery_neighborhood ? ` - ${order.delivery_neighborhood}` : ""}
                          </p>
                        )}
                        {order.customer_phone && (
                          <p className="text-xs text-muted-foreground">📞 {order.customer_phone}</p>
                        )}
                      </div>
                    </div>
                    <span className="text-lg font-bold text-foreground">R$ {Number(order.total).toFixed(2)}</span>
                  </div>

                  <div className="mt-4 space-y-1">
                    {order.order_items?.map((oi) => (
                      <div key={oi.id} className="flex justify-between text-sm">
                        <span className="text-foreground">
                          {oi.quantity}x {oi.menu_items?.name}
                          {isItemForPreparationArea(oi.menu_items?.preparation_area, "garcom") && (
                            <span className="ml-2 inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                              Garçom retira
                            </span>
                          )}
                        </span>
                        <span className="text-muted-foreground">
                          R$ {(Number(oi.unit_price) * oi.quantity).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {order.status !== "entregue" && order.status !== "cancelado" && (
                    <div className="mt-4 flex gap-2">
                      <Button
                        variant="ocean"
                        size="sm"
                        onClick={() => advanceStatus(order.id, order.status)}
                      >
                        Avançar para {statusConfig[statusFlow[statusFlow.indexOf(order.status) + 1]]?.label}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => updateOrderStatus.mutate({ orderId: order.id, status: "cancelado" })}
                        className="text-destructive hover:text-destructive"
                      >
                        Cancelar
                      </Button>
                    </div>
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
