import { Link } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIngredients } from "@/hooks/use-ingredients";
import { isLowStock } from "@/lib/stock";

/** Aviso no painel quando algum insumo atinge o estoque mínimo. */
export function LowStockAlert() {
  const { ingredients } = useIngredients();
  const low = ingredients.filter(isLowStock);
  if (low.length === 0) return null;
  const names = low.slice(0, 4).map((i) => `${i.name} (${Number(i.stock_quantity).toLocaleString("pt-BR")} ${i.unit})`).join(", ");
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
      <AlertTriangle className="h-6 w-6 shrink-0 text-amber-600" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-foreground">
          {low.length === 1 ? "1 insumo no estoque mínimo" : `${low.length} insumos no estoque mínimo`}
        </p>
        <p className="text-sm text-muted-foreground">{names}{low.length > 4 ? ` e mais ${low.length - 4}` : ""}</p>
      </div>
      <Button asChild variant="outline" size="sm"><Link to="/estoque">Ver estoque</Link></Button>
    </div>
  );
}
