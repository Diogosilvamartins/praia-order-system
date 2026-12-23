import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PackagePlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import type { Ingredient } from "@/hooks/use-ingredients";

const toNumber = (v: string) => Number(v.replace(",", "."));

/** Entrada de estoque / compra de um insumo, com opção de atualizar o custo unitário. */
export function StockEntryDialog({ ingredient, onClose }: { ingredient: Ingredient | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setQuantity("");
    setUnitCost("");
    setReason("");
  }, [ingredient?.id]);

  const submit = async () => {
    if (!ingredient) return;
    const qty = toNumber(quantity);
    const cost = unitCost.trim() === "" ? null : toNumber(unitCost);
    if (!(qty > 0)) return toast.error("Informe a quantidade comprada");
    if (cost !== null && !(cost >= 0)) return toast.error("Custo unitário inválido");
    setSaving(true);
    try {
      const { error } = await supabase.rpc("register_stock_entry", {
        _ingredient_id: ingredient.id, _quantity: qty, _unit_cost: cost, _reason: reason.trim() || null,
      });
      if (error) throw error;
      await Promise.all(["ingredients", "product-costs", "recipe-costs"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
      toast.success(cost !== null ? "Entrada registrada e custo atualizado!" : "Entrada registrada!");
      onClose();
    } catch {
      toast.error("Não foi possível registrar a entrada. Só o dono ou o gerente pode lançar estoque");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!ingredient} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Entrada de Estoque / Compra</DialogTitle>
          <DialogDescription>
            {ingredient ? `${ingredient.name}: estoque atual de ${Number(ingredient.stock_quantity).toLocaleString("pt-BR")} ${ingredient.unit}.` : ""}
          </DialogDescription>
        </DialogHeader>
        {ingredient && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="entry-quantity">Quantidade comprada ({ingredient.unit})</Label>
              <Input id="entry-quantity" inputMode="decimal" value={quantity} placeholder="Ex.: 5" onChange={(e) => setQuantity(e.target.value.replace(/[^\d.,]/g, ""))} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="entry-cost">Novo custo por {ingredient.unit} (R$, opcional)</Label>
              <Input id="entry-cost" inputMode="decimal" value={unitCost} placeholder={`Atual: ${Number(ingredient.cost_per_unit).toFixed(2).replace(".", ",")}`} onChange={(e) => setUnitCost(e.target.value.replace(/[^\d.,]/g, ""))} />
              <p className="text-xs text-muted-foreground">Preenchido, substitui o custo do insumo e recalcula os produtos que o usam.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="entry-reason">Observação (opcional)</Label>
              <Input id="entry-reason" value={reason} maxLength={200} placeholder="Ex.: Compra no atacado" onChange={(e) => setReason(e.target.value)} />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancelar</Button>
          <Button type="button" className="gap-2" disabled={saving} onClick={submit}><PackagePlus className="h-4 w-4" /> Registrar entrada</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
