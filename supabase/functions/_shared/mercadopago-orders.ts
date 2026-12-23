// O que acontece com o pedido quando o Mercado Pago confirma (ou devolve) o pagamento.
// deno-lint-ignore-file no-explicit-any

/** Conta da mesa e venda do caixa: marca os pedidos como pagos. Pedido do cardápio: grava o pedido (uma vez só). Devolve o pedido criado. */
export async function settleOrderCharge(admin: any, row: any): Promise<string | null> {
  // Uma parte aprovada não quita os pedidos nem libera a parte dos outros ocupantes.
  if (row.payload?.guestId) {
    const { error } = await admin.rpc("settle_guest_bill", { _charge_id: row.id });
    if (error) throw error;
    return null;
  }
  const method = row.method === "pix" ? "pix" : "online";
  if (row.kind !== "pedido") {
    // Venda do caixa paga antes de ser lançada não tem pedido ainda: a tela do caixa registra
    const ids: string[] = row.payload?.orderIds ?? [];
    if (!ids.length) return null;
    const { error } = await admin.from("orders").update({ payment_method: method })
      .in("id", ids).eq("tenant_id", row.tenant_id);
    if (error) throw error;
    return null;
  }
  // O id da cobrança identifica o pedido: repetir a confirmação não manda o pedido duas vezes à cozinha
  const { data, error } = await admin.rpc("_place_order", {
    _tenant: row.tenant_id, _table_name: row.payload.tableName || "Online",
    _items: row.payload.items, _client_request_id: row.id, _guest_id: null,
  });
  if (error) throw error;
  const orderId = data?.id as string;
  const { error: payError } = await admin.from("orders").update({ payment_method: method }).eq("id", orderId);
  if (payError) throw payError;
  const { error: linkError } = await admin.from("mercadopago_payments").update({ order_id: orderId }).eq("id", row.id);
  if (linkError) throw linkError;
  return orderId;
}

/** Pagamento devolvido: a conta da mesa volta a ficar em aberto. */
export async function undoOrderCharge(admin: any, row: any) {
  if (row.payload?.guestId) return;
  const ids = row.kind !== "pedido" ? (row.payload?.orderIds ?? []) : row.order_id ? [row.order_id] : [];
  if (!ids.length) return;
  const { error } = await admin.from("orders").update({ payment_method: null }).in("id", ids).eq("tenant_id", row.tenant_id);
  if (error) throw error;
}
