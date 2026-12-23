export type WaiterReportRow = {
  waiter_id: string | null;
  name: string;
  attendances: number;
  quantity: number;
  consumption_cents: number;
  expected_fee_cents: number;
  received_fee_cents: number;
};

export function rankWaiters(rows: WaiterReportRow[]) {
  return [...rows].sort((a, b) => b.attendances - a.attendances || b.consumption_cents - a.consumption_cents || a.name.localeCompare(b.name));
}

export function waiterReportTotals(rows: WaiterReportRow[]) {
  return rows.reduce((totals, row) => ({
    attendances: totals.attendances + row.attendances,
    consumption_cents: totals.consumption_cents + row.consumption_cents,
    received_fee_cents: totals.received_fee_cents + row.received_fee_cents,
    attributed_fee_cents: totals.attributed_fee_cents + (row.waiter_id ? row.received_fee_cents : 0),
  }), { attendances: 0, consumption_cents: 0, received_fee_cents: 0, attributed_fee_cents: 0 });
}