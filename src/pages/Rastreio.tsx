import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { Clock, ChefHat, CheckCircle, Truck, XCircle, MapPin, Package } from "lucide-react";

type OrderStatus = "novo" | "preparando" | "pronto" | "entregue" | "cancelado";

const statusSteps: { key: OrderStatus; label: string; icon: typeof Clock }[] = [
  { key: "novo", label: "Pedido Recebido", icon: Package },
  { key: "preparando", label: "Preparando", icon: ChefHat },
  { key: "pronto", label: "Pronto", icon: CheckCircle },
  { key: "entregue", label: "Entregue", icon: Truck },
];

type Order = {
  id: string;
  order_number: number;
  status: OrderStatus;
  total: number;
  order_type: "mesa" | "delivery";
  delivery_address: string | null;
  delivery_neighborhood: string | null;
  delivery_fee: number;
  customer_name: string | null;
  created_at: string;
  order_items: {
    id: string;
    quantity: number;
    unit_price: number;
    menu_items: { name: string } | null;
  }[];
};

export default function Rastreio() {
  const { orderId } = useParams<{ orderId: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchOrder = async () => {
    if (!orderId) return;
    const { data, error } = await supabase
      .from("orders")
      .select("*, order_items(id, quantity, unit_price, menu_items(name))")
      .eq("id", orderId)
      .maybeSingle();

    if (!error && data) {
      setOrder(data as unknown as Order);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchOrder();

    // Realtime subscription for this order
    const channel = supabase
      .channel(`order-${orderId}`)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "orders",
        filter: `id=eq.${orderId}`,
      }, (payload) => {
        setOrder((prev) => prev ? { ...prev, ...payload.new } as Order : prev);
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [orderId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <h1 className="text-2xl font-bold text-foreground mb-2">Pedido não encontrado</h1>
        <p className="text-muted-foreground">Verifique o link e tente novamente.</p>
      </div>
    );
  }

  const currentIdx = order.status === "cancelado" ? -1 : statusSteps.findIndex((s) => s.key === order.status);

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 bg-[hsl(var(--ocean-dark))] text-[hsl(var(--primary-foreground))] shadow-lg">
        <div className="max-w-lg mx-auto px-4 py-4">
          <h1 className="text-xl font-display font-bold">🏖️ BeachServe</h1>
          <p className="text-sm opacity-80">Acompanhe seu pedido</p>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          {/* Order header */}
          <div className="bg-card rounded-2xl border border-border p-5">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-2xl font-bold text-foreground">Pedido #{order.order_number}</h2>
              {order.order_type === "delivery" && (
                <span className="px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium flex items-center gap-1">
                  <MapPin className="h-3 w-3" /> Delivery
                </span>
              )}
            </div>
            {order.customer_name && (
              <p className="text-sm text-muted-foreground">👤 {order.customer_name}</p>
            )}
            <p className="text-xs text-muted-foreground mt-1">
              {new Date(order.created_at).toLocaleString("pt-BR")}
            </p>
          </div>
        </motion.div>

        {/* Status tracker */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <div className="bg-card rounded-2xl border border-border p-5">
            <h3 className="font-semibold text-foreground mb-5">Status do Pedido</h3>

            {order.status === "cancelado" ? (
              <div className="flex items-center gap-3 p-4 rounded-xl bg-destructive/10">
                <XCircle className="h-6 w-6 text-destructive" />
                <div>
                  <p className="font-semibold text-destructive">Pedido Cancelado</p>
                  <p className="text-sm text-muted-foreground">Entre em contato para mais informações.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-0">
                {statusSteps.map((step, idx) => {
                  const isCompleted = idx <= currentIdx;
                  const isCurrent = idx === currentIdx;
                  const StepIcon = step.icon;

                  return (
                    <div key={step.key} className="flex items-start gap-4">
                      <div className="flex flex-col items-center">
                        <motion.div
                          animate={isCurrent ? { scale: [1, 1.15, 1] } : {}}
                          transition={{ repeat: isCurrent ? Infinity : 0, duration: 2 }}
                          className={cn(
                            "w-10 h-10 rounded-full flex items-center justify-center transition-all",
                            isCompleted
                              ? "bg-primary text-primary-foreground shadow-md"
                              : "bg-muted text-muted-foreground"
                          )}
                        >
                          <StepIcon className="h-5 w-5" />
                        </motion.div>
                        {idx < statusSteps.length - 1 && (
                          <div className={cn(
                            "w-0.5 h-8 transition-all",
                            idx < currentIdx ? "bg-primary" : "bg-border"
                          )} />
                        )}
                      </div>
                      <div className="pt-2">
                        <p className={cn(
                          "font-medium text-sm",
                          isCompleted ? "text-foreground" : "text-muted-foreground"
                        )}>
                          {step.label}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </motion.div>

        {/* Delivery address */}
        {order.order_type === "delivery" && order.delivery_address && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
            <div className="bg-card rounded-2xl border border-border p-5">
              <h3 className="font-semibold text-foreground mb-2 flex items-center gap-2">
                <MapPin className="h-4 w-4" /> Endereço de Entrega
              </h3>
              <p className="text-sm text-muted-foreground">{order.delivery_address}</p>
              {order.delivery_neighborhood && (
                <p className="text-sm text-muted-foreground">{order.delivery_neighborhood}</p>
              )}
            </div>
          </motion.div>
        )}

        {/* Order items */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
          <div className="bg-card rounded-2xl border border-border p-5">
            <h3 className="font-semibold text-foreground mb-3">Itens do Pedido</h3>
            <div className="space-y-2">
              {order.order_items?.map((oi) => (
                <div key={oi.id} className="flex justify-between text-sm">
                  <span className="text-foreground">{oi.quantity}x {oi.menu_items?.name}</span>
                  <span className="text-muted-foreground">R$ {(Number(oi.unit_price) * oi.quantity).toFixed(2)}</span>
                </div>
              ))}
              {order.order_type === "delivery" && order.delivery_fee > 0 && (
                <div className="flex justify-between text-sm pt-2 border-t border-border">
                  <span className="text-muted-foreground">🚚 Taxa de entrega</span>
                  <span className="text-muted-foreground">R$ {Number(order.delivery_fee).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-border">
                <span className="font-semibold text-foreground">Total</span>
                <span className="font-bold text-accent">R$ {Number(order.total).toFixed(2)}</span>
              </div>
            </div>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
