type CancellationOrder = {
  status: string;
  payment_method?: string | null;
  order_items: { guest_id?: string | null }[];
};

export function canRequestOrderCancellation(order: CancellationOrder, guestId: string) {
  return ["novo", "preparando", "pronto"].includes(order.status)
    && !order.payment_method
    && order.order_items.length > 0
    && order.order_items.every((item) => item.guest_id === guestId);
}

export const cancellationStatusLabel = {
  pending: "Cancelamento aguardando o garçom",
  approved: "Cancelamento autorizado pelo garçom",
  rejected: "Cancelamento recusado pelo garçom",
};