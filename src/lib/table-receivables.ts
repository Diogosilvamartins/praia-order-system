import type { DbOrder } from "@/hooks/use-orders";
import type { DbTable } from "@/hooks/use-tables";

export type ReceivableTable = Pick<DbTable, "id" | "name" | "current_order_id">;
export type ReceivableOrder = Pick<DbOrder, "id" | "table_name" | "status" | "total">;

const normalizeTableLabel = (value: string) =>
  (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

export function doesOrderBelongToTable(order: ReceivableOrder, table: ReceivableTable) {
  if (order.table_name === table.name) return true;
  if (table.current_order_id && table.current_order_id === order.id) return true;

  const normalizedOrder = normalizeTableLabel(order.table_name);
  const normalizedTable = normalizeTableLabel(table.name);
  if (normalizedOrder.length > 0 && normalizedOrder === normalizedTable) return true;

  const orderDigits = (order.table_name || "").replace(/\D/g, "");
  const tableDigits = (table.name || "").replace(/\D/g, "");
  return orderDigits.length > 0 && orderDigits === tableDigits;
}

export function getTableReceivables<T extends ReceivableTable>(
  tables: T[],
  orders: ReceivableOrder[]
) {
  return tables.map((table) => {
    const tableOrders = orders.filter(
      (order) =>
        order.status !== "entregue" &&
        order.status !== "cancelado" &&
        doesOrderBelongToTable(order, table)
    );

    return {
      table,
      orderCount: tableOrders.length,
      total: tableOrders.reduce((sum, order) => sum + Number(order.total), 0),
    };
  });
}
