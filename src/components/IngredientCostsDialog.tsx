import { useEffect, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useIngredients, type Ingredient } from "@/hooks/use-ingredients";

const UNITS = ["kg", "g", "L", "ml", "un"];
const toNumber = (v: string) => Number(v.replace(",", "."));

function UnitSelect({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const options = UNITS.includes(value) ? UNITS : [...UNITS, value];
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="h-9 w-20"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
    </Select>
  );
}

function IngredientRow({ ingredient, onSaved }: { ingredient: Ingredient; onSaved: () => void }) {
  const { updateIngredient, deleteIngredient } = useIngredients();
  const [name, setName] = useState(ingredient.name);
  const [unit, setUnit] = useState(ingredient.unit);
  const [cost, setCost] = useState(String(Number(ingredient.cost_per_unit)).replace(".", ","));

  useEffect(() => {
    setName(ingredient.name);
    setUnit(ingredient.unit);
    setCost(String(Number(ingredient.cost_per_unit)).replace(".", ","));
  }, [ingredient]);

  const dirty = name.trim() !== ingredient.name || unit !== ingredient.unit || toNumber(cost) !== Number(ingredient.cost_per_unit);

  const save = async () => {
    const value = toNumber(cost);
    if (!name.trim()) return toast.error("Informe o nome do insumo");
    if (!(value >= 0) || cost.trim() === "") return toast.error("Custo inválido");
    try {
      await updateIngredient.mutateAsync({ id: ingredient.id, name: name.trim(), unit, cost_per_unit: value });
      onSaved();
      toast.success("Insumo atualizado. Os custos dos produtos foram recalculados.");
    } catch {
      toast.error("Não foi possível salvar o insumo");
    }
  };

  const remove = async () => {
    if (!window.confirm(`Apagar o insumo "${ingredient.name}"?`)) return;
    try {
      await deleteIngredient.mutateAsync(ingredient.id);
      toast.success("Insumo apagado");
    } catch {
      toast.error("Este insumo está na ficha técnica de algum produto. Remova-o da ficha antes de apagar.");
    }
  };

  return (
    <li className="flex items-center gap-2">
      <Input aria-label={`Nome de ${ingredient.name}`} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="h-9 flex-1" />
      <UnitSelect value={unit} onChange={setUnit} label={`Unidade de ${ingredient.name}`} />
      <Input aria-label={`Custo de ${ingredient.name}`} inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value.replace(/[^\d.,]/g, ""))} className="h-9 w-24" />
      <Button type="button" size="icon" variant={dirty ? "default" : "ghost"} className="h-9 w-9 shrink-0" disabled={!dirty || updateIngredient.isPending} aria-label={`Salvar ${ingredient.name}`} onClick={save}>
        <Save className="h-4 w-4" />
      </Button>
      <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label={`Apagar ${ingredient.name}`} onClick={remove}>
        <Trash2 className="h-4 w-4" />
      </Button>
    </li>
  );
}

/** Cadastro rápido de insumos e seus custos; o estoque continua na tela Estoque. */
export function IngredientCostsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const { ingredients, isLoading, createIngredient } = useIngredients();
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("kg");
  const [cost, setCost] = useState("");

  const refreshCosts = () => {
    queryClient.invalidateQueries({ queryKey: ["product-costs"] });
    queryClient.invalidateQueries({ queryKey: ["recipe-costs"] });
  };

  const add = async () => {
    const value = toNumber(cost);
    if (!name.trim()) return toast.error("Informe o nome do insumo");
    if (!(value >= 0) || cost.trim() === "") return toast.error("Informe o custo por unidade");
    try {
      await createIngredient.mutateAsync({ name: name.trim(), unit, cost_per_unit: value, stock_quantity: 0, min_stock: 0, expiry_date: null });
      setName("");
      setCost("");
      toast.success("Insumo cadastrado!");
    } catch {
      toast.error("Não foi possível cadastrar o insumo");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Insumos / Custos</DialogTitle>
          <DialogDescription>
            Custo por unidade de cada insumo. Ao mudar um preço, o custo dos produtos que usam o insumo é recalculado.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Input aria-label="Nome do novo insumo" placeholder="Ex.: Camarão limpo" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className="h-9 flex-1" />
            <UnitSelect value={unit} onChange={setUnit} label="Unidade do novo insumo" />
            <Input aria-label="Custo do novo insumo" inputMode="decimal" placeholder="R$ / un." value={cost} onChange={(e) => setCost(e.target.value.replace(/[^\d.,]/g, ""))} className="h-9 w-24" />
            <Button type="button" className="h-9 shrink-0 gap-1" disabled={createIngredient.isPending} onClick={add}><Plus className="h-4 w-4" /> Adicionar</Button>
          </div>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Carregando...</p>
          ) : ingredients.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">Nenhum insumo cadastrado.</p>
          ) : (
            <ul className="space-y-2">
              {ingredients.map((ingredient) => <IngredientRow key={ingredient.id} ingredient={ingredient} onSaved={refreshCosts} />)}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
