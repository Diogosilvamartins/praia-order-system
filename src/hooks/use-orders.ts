import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenant } from "@/hooks/useTenant";
import { createRequestIdTracker, orderSignature } from "@/lib/request-id";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useRef, useCallback } from "react";

export type DbOrder = {
  id: string;
  order_number: number;
  table_name: string;
  status: "novo" | "preparando" | "pronto" | "entregue" | "cancelado";
  total: number;
  order_type?: string;
  delivery_address?: string | null;
  delivery_neighborhood?: string | null;
  delivery_reference?: string | null;
  delivery_fee?: number;
  customer_name?: string | null;
  customer_phone?: string | null;
  payment_method?: string;
  created_at: string;
  updated_at: string;
  order_items: DbOrderItem[];
};

export type DbOrderItem = {
  id: string;
  order_id: string;
  menu_item_id: string;
  quantity: number;
  notes: string | null;
  unit_price: number;
  menu_items: {
    id: string;
    name: string;
    description: string;
    price: number;
    preparation_area?: string;
    categories?: { name: string } | null;
  };
};

export function useOrders(options?: { muted?: boolean }) {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();
  const requestIds = useRef(createRequestIdTracker());
  const muted = options?.muted ?? false;
  const knownOrderIds = useRef<Set<string>>(new Set());
  const isInitialLoad = useRef(true);

  const playNotificationSound = useCallback(() => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const playTone = (freq: number, start: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = freq;
        osc.type = "sine";
        gain.gain.setValueAtTime(0.3, ctx.currentTime + start);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + start + duration);
        osc.start(ctx.currentTime + start);
        osc.stop(ctx.currentTime + start + duration);
      };
      playTone(880, 0, 0.15);
      playTone(1100, 0.15, 0.15);
      playTone(1320, 0.3, 0.25);
    } catch (e) {
      console.warn("Could not play notification sound", e);
    }
  }, []);

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["orders", tenantId],
    queryFn: async () => {
      let query = supabase
        .from("orders")
        .select("*, order_items(*, menu_items(id, name, description, price, preparation_area, categories(name)))");
      if (tenantId) query = query.eq("tenant_id", tenantId);
      const { data, error } = await query
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as DbOrder[];
    },
  });

  // Track known order IDs and play sound on new ones
  useEffect(() => {
    if (isLoading) return;
    const currentIds = new Set(orders.map((o) => o.id));
    if (isInitialLoad.current) {
      knownOrderIds.current = currentIds;
      isInitialLoad.current = false;
      return;
    }
    const hasNew = orders.some(
      (o) => !knownOrderIds.current.has(o.id) && o.status === "novo"
    );
    if (hasNew && !muted) {
      playNotificationSound();
    }
    knownOrderIds.current = currentIds;
  }, [orders, isLoading, playNotificationSound, muted]);

  // Realtime subscription
  useEffect(() => {
    const channel = supabase
      .channel("orders-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
        queryClient.invalidateQueries({ queryKey: ["orders"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "order_items" }, () => {
        queryClient.invalidateQueries({ queryKey: ["orders"] });
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [queryClient]);

  const updateOrderStatus = useMutation({
    mutationFn: async ({ orderId, status }: { orderId: string; status: DbOrder["status"] }) => {
      const { error } = await supabase
        .from("orders")
        .update({ status })
        .eq("id", orderId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["orders"] }),
  });

  const addOrder = useMutation({
    mutationFn: async (order: {
      table_name: string;
      items: { menu_item_id: string; quantity: number; unit_price: number; notes?: string }[];
      order_type?: "mesa" | "delivery";
    }) => {
      if (!tenantId) throw new Error("Sem estabelecimento ativo");
      const items = order.items.map((i) => ({ menu_item_id: i.menu_item_id, quantity: i.quantity, notes: i.notes ?? null }));
      // Reenviar o mesmo pedido (conexão caiu) não lança outro na cozinha
      const requestId = requestIds.current.get(orderSignature(`${tenantId}:${order.table_name}`, items));
      const { data, error } = await supabase.rpc("submit_order", {
        _tenant_id: tenantId,
        _table_name: order.table_name,
        _items: items,
        _client_request_id: requestId,
      });
      if (error) {
        // Período grátis encerrado sem plano: o banco recusa novos pedidos
        if (error.message?.includes("trial_expired")) toast.error("O período de teste grátis terminou. Escolha um plano em Assinatura para voltar a lançar pedidos.", { duration: 10000 });
        throw error;
      }
      requestIds.current.reset();
      return data as { id: string; order_number: number; duplicate: boolean };
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["orders"] }),
  });

  const todayTotal = orders
    .filter((o) => o.status !== "cancelado")
    .reduce((sum, o) => sum + Number(o.total), 0);

  const activeOrders = orders.filter(
    (o) => o.status !== "entregue" && o.status !== "cancelado"
  );

  return { orders, activeOrders, todayTotal, isLoading, updateOrderStatus, addOrder };
}
