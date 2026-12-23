// Mesas em ordem numérica: "Mesa 8" antes de "Mesa 10", "99 - Balcão" por último.
const tableNumber = (name: string) => {
  const match = (name || "").match(/\d+/);
  return match ? Number(match[0]) : null;
};

export function compareTableNames(a: string, b: string) {
  const na = tableNumber(a);
  const nb = tableNumber(b);
  if (na !== null && nb !== null && na !== nb) return na - nb;
  if (na !== null && nb === null) return -1;
  if (na === null && nb !== null) return 1;
  return (a || "").localeCompare(b || "", "pt-BR", { numeric: true, sensitivity: "base" });
}

export function sortTablesByName<T extends { name: string }>(tables: T[]): T[] {
  return [...tables].sort((x, y) => compareTableNames(x.name, y.name));
}

export function isTableInService(
  table: { status: string; assigned_waiter_id: string | null },
  waiterId: string,
) {
  return table.assigned_waiter_id === waiterId || table.status === "occupied";
}
