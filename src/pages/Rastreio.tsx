import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { Clock, ChefHat, CheckCircle, Truck, XCircle, MapPin, Package } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

type OrderStatus = "novo" | "preparando" | "pronto" | "entregue" | "cancelado";

const statusSteps: { key: OrderStatus; label: string; sublabel: string; icon: typeof Clock }[] = [
  { key: "novo", label: "Pedido Recebido", sublabel: "Seu pedido foi registrado", icon: Package },
  { key: "preparando", label: "Preparando", sublabel: "Estamos preparando seu pedido", icon: ChefHat },
  { key: "pronto", label: "Pronto", sublabel: "Pedido pronto para retirada/entrega", icon: CheckCircle },
  { key: "entregue", label: "Entregue", sublabel: "Pedido entregue com sucesso!", icon: Truck },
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
  updated_at: string;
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
  const [statusChanged, setStatusChanged] = useState(false);
  
  const { toast } = useToast();

  const fetchOrder = async () => {
    if (!orderId) return;
    const { data, error } = await supabase.rpc("get_order_public", { _id: orderId });

    if (!error && data) {
      const next = data as unknown as Order;
      setOrder((prev) => {
        if (prev && prev.status !== next.status) {
          const step = statusSteps.find((s) => s.key === next.status);
          if (step) toast({ title: `🔔 ${step.label}`, description: step.sublabel });
          setStatusChanged(true);
          setTimeout(() => setStatusChanged(false), 2000);
        }
        return next;
      });
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchOrder();
    // O andamento é conferido a cada 10 segundos
    const poll = setInterval(fetchOrder, 10000);

    const channel = supabase
      .channel(`order-track-${orderId}`)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "orders",
        filter: `id=eq.${orderId}`,
      }, (payload) => {
        const newData = payload.new as any;
        setOrder((prev) => {
          if (!prev) return prev;
          const newStatus = newData.status as OrderStatus;
          // Show notification on status change
          if (prev.status !== newStatus) {
            const step = statusSteps.find(s => s.key === newStatus);
            if (step) {
              toast({
                title: `🔔 ${step.label}`,
                description: step.sublabel,
              });
            }
            setStatusChanged(true);
            setTimeout(() => setStatusChanged(false), 2000);
          }
          return { ...prev, ...newData } as Order;
        });
      })
      .subscribe();

    return () => { clearInterval(poll); supabase.removeChannel(channel); };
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
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-display font-bold">🏖️ BeachServe</h1>
            <p className="text-sm opacity-80">Acompanhe seu pedido</p>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 backdrop-blur-sm">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-400" />
            </span>
            <span className="text-xs font-medium">Ao vivo</span>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
        {/* Order header */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <div className={cn(
            "bg-card rounded-2xl border border-border p-5 transition-all duration-500",
            statusChanged && "ring-2 ring-primary ring-offset-2 ring-offset-background"
          )}>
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
                            "w-10 h-10 rounded-full flex items-center justify-center transition-all duration-500",
                            isCompleted
                              ? "bg-primary text-primary-foreground shadow-md"
                              : "bg-muted text-muted-foreground"
                          )}
                        >
                          <StepIcon className="h-5 w-5" />
                        </motion.div>
                        {idx < statusSteps.length - 1 && (
                          <motion.div
                            initial={{ scaleY: 0 }}
                            animate={{ scaleY: 1 }}
                            className={cn(
                              "w-0.5 h-8 transition-all duration-500 origin-top",
                              idx < currentIdx ? "bg-primary" : "bg-border"
                            )}
                          />
                        )}
                      </div>
                      <div className="pt-1.5">
                        <AnimatePresence mode="wait">
                          <motion.div
                            key={`${step.key}-${isCompleted}`}
                            initial={statusChanged ? { x: -10, opacity: 0 } : false}
                            animate={{ x: 0, opacity: 1 }}
                            transition={{ duration: 0.3 }}
                          >
                            <p className={cn(
                              "font-medium text-sm transition-colors duration-500",
                              isCompleted ? "text-foreground" : "text-muted-foreground"
                            )}>
                              {step.label}
                            </p>
                            {isCurrent && (
                              <motion.p
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: "auto" }}
                                className="text-xs text-primary mt-0.5"
                              >
                                {step.sublabel}
                              </motion.p>
                            )}
                          </motion.div>
                        </AnimatePresence>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Progress bar */}
            {order.status !== "cancelado" && (
              <div className="mt-5">
                <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                  <motion.div
                    className="h-full bg-primary rounded-full"
                    initial={{ width: "0%" }}
                    animate={{ width: `${((currentIdx + 1) / statusSteps.length) * 100}%` }}
                    transition={{ duration: 0.8, ease: "easeOut" }}
                  />
                </div>
                <p className="text-xs text-muted-foreground text-right mt-1">
                  {currentIdx + 1} de {statusSteps.length} etapas
                </p>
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

        {/* Last updated */}
        <p className="text-center text-xs text-muted-foreground pb-4">
          Última atualização: {new Date(order.updated_at || order.created_at).toLocaleString("pt-BR")}
        </p>
      </main>
    </div>
  );
}
