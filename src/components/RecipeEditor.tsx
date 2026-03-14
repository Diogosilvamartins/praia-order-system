import { useState } from "react";
import { useIngredients } from "@/hooks/use-ingredients";
import { useRecipeItems } from "@/hooks/use-ingredients";
import { Plus, Trash2, Calculator } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type Props = {
  menuItemId: string;
  currentPrice: number;
};

export function RecipeEditor({ menuItemId, currentPrice }: Props) {
  const { ingredients } = useIngredients();
  const { recipeItems, totalCost, addRecipeItem, removeRecipeItem, updateRecipeItem } = useRecipeItems(menuItemId);
  const [selectedIngredient, setSelectedIngredient] = useState("");
  const [qty, setQty] = useState("1");

  const handleAdd = async () => {
    if (!selectedIngredient) { toast.error("Selecione um ingrediente"); return; }
    const quantity_used = parseFloat(qty) || 1;
    try {
      await addRecipeItem.mutateAsync({ menu_item_id: menuItemId, ingredient_id: selectedIngredient, quantity_used });
      setSelectedIngredient("");
      setQty("1");
      toast.success("Ingrediente adicionado à receita!");
    } catch {
      toast.error("Erro ao adicionar (já existe na receita?)");
    }
  };

  const margin = currentPrice > 0 ? ((currentPrice - totalCost) / currentPrice) * 100 : 0;
  const markup = totalCost > 0 ? ((currentPrice / totalCost) - 1) * 100 : 0;

  const availableIngredients = ingredients.filter(
    (ing) => !recipeItems.some((ri) => ri.ingredient_id === ing.id)
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 mb-2">
        <Calculator className="h-4 w-4 text-primary" />
        <h4 className="font-semibold text-foreground text-sm">Composição / Receita</h4>
      </div>

      {/* Recipe items list */}
      {recipeItems.length > 0 ? (
        <div className="space-y-2">
          {recipeItems.map((ri) => (
            <div key={ri.id} className="flex items-center gap-2 p-2 rounded-lg bg-secondary/30 border border-border/50">
              <span className="flex-1 text-sm text-foreground truncate">{ri.ingredients?.name}</span>
              <input
                type="number"
                step="0.1"
                min="0.1"
                value={ri.quantity_used}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (val > 0) updateRecipeItem.mutate({ id: ri.id, quantity_used: val });
                }}
                className="w-16 px-2 py-1 rounded-md bg-background border border-border text-foreground text-sm text-center"
              />
              <span className="text-xs text-muted-foreground w-8">{ri.ingredients?.unit}</span>
              <span className="text-xs text-muted-foreground w-20 text-right">
                R$ {(Number(ri.ingredients?.cost_per_unit ?? 0) * ri.quantity_used).toFixed(2)}
              </span>
              <button
                onClick={() => removeRecipeItem.mutate(ri.id)}
                className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground py-2">Nenhum ingrediente cadastrado nesta receita.</p>
      )}

      {/* Add ingredient */}
      <div className="flex gap-2">
        <Select value={selectedIngredient} onValueChange={setSelectedIngredient}>
          <SelectTrigger className="flex-1 rounded-lg text-sm h-9">
            <SelectValue placeholder="Adicionar ingrediente..." />
          </SelectTrigger>
          <SelectContent>
            {availableIngredients.map((ing) => (
              <SelectItem key={ing.id} value={ing.id}>
                {ing.name} (R$ {Number(ing.cost_per_unit).toFixed(2)}/{ing.unit})
              </SelectItem>
            ))}
            {availableIngredients.length === 0 && (
              <div className="px-3 py-2 text-sm text-muted-foreground">Nenhum disponível</div>
            )}
          </SelectContent>
        </Select>
        <input
          type="number"
          step="0.1"
          min="0.1"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          className="w-16 px-2 py-1 rounded-lg bg-background border border-border text-foreground text-sm text-center h-9"
        />
        <Button size="sm" onClick={handleAdd} disabled={addRecipeItem.isPending} className="h-9">
          <Plus className="h-4 w-4" />
        </Button>
      </div>

      {/* Cost summary */}
      {recipeItems.length > 0 && (
        <div className="bg-muted/50 rounded-xl p-3 space-y-1.5 border border-border/50">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Custo (CMV)</span>
            <span className="font-bold text-foreground">R$ {totalCost.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Preço de venda</span>
            <span className="text-foreground">R$ {currentPrice.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-sm border-t border-border pt-1.5">
            <span className="text-muted-foreground">Lucro bruto</span>
            <span className={cn("font-semibold", currentPrice - totalCost > 0 ? "text-green-600" : "text-destructive")}>
              R$ {(currentPrice - totalCost).toFixed(2)}
            </span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Margem</span>
            <span className={cn("font-semibold", margin > 0 ? "text-green-600" : "text-destructive")}>
              {margin.toFixed(1)}%
            </span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Markup</span>
            <span className="text-foreground">{markup.toFixed(0)}%</span>
          </div>
          {totalCost > 0 && (
            <div className="pt-1.5 border-t border-border">
              <p className="text-xs text-muted-foreground">💡 Sugestão de preço:</p>
              <div className="flex gap-3 mt-1">
                <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                  ×2.5 = R$ {(totalCost * 2.5).toFixed(2)}
                </span>
                <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                  ×3.0 = R$ {(totalCost * 3).toFixed(2)}
                </span>
                <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                  ×3.5 = R$ {(totalCost * 3.5).toFixed(2)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
