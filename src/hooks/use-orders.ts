import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useEffect } from "react";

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
    category: string;
  };
};

export function useOrders() {
  const queryClient = useQueryClient();

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["orders"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select("*, order_items(*, menu_items(id, name, description, price, category))")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as DbOrder[];
    },
  });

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
      delivery_address?: string;
      delivery_neighborhood?: string;
      delivery_reference?: string;
      delivery_fee?: number;
      customer_name?: string;
      customer_phone?: string;
    }) => {
      const total = order.items.reduce((sum, i) => sum + i.unit_price * i.quantity, 0) + (order.delivery_fee || 0);
      const { data: newOrder, error } = await supabase
        .from("orders")
        .insert({
          table_name: order.table_name,
          total,
          status: "novo" as const,
          order_type: order.order_type || "mesa",
          delivery_address: order.delivery_address || null,
          delivery_neighborhood: order.delivery_neighborhood || null,
          delivery_reference: order.delivery_reference || null,
          delivery_fee: order.delivery_fee || 0,
          customer_name: order.customer_name || null,
          customer_phone: order.customer_phone || null,
        })
        .select()
        .single();
      if (error) throw error;

      const orderItems = order.items.map((i) => ({ ...i, order_id: newOrder.id }));
      const { error: itemsError } = await supabase.from("order_items").insert(orderItems);
      if (itemsError) throw itemsError;

      return newOrder;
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
