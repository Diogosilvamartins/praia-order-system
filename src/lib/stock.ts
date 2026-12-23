type StockLevel = { stock_quantity: number; min_stock: number };

/**
 * Estoque em alerta: atingiu ou ficou abaixo do mínimo.
 * Insumo sem mínimo e sem estoque informados (0 e 0) não é controlado e não alerta.
 */
export function isLowStock({ stock_quantity, min_stock }: StockLevel): boolean {
  const stock = Number(stock_quantity);
  const min = Number(min_stock);
  if (stock === 0 && min === 0) return false;
  return stock <= min;
}
