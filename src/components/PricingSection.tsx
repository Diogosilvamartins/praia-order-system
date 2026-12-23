import { useEffect, useState } from "react";
import { Calculator, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useIngredients } from "@/hooks/use-ingredients";
import { DEFAULT_TARGET_CMV, rowTotal, useProductCosts, type ProductCosts, type RecipeRow } from "@/hooks/use-product-costs";
import { cmvLevel, grossProfit, profitMarginPercent, realCmvPercent, suggestedPrice, type PricingLevel } from "@/lib/pricing";

type Props = {
  /** Produto em edição; null em produto novo. */
  productId: string | null;
  /** Preço de venda digitado no formulário. */
  price: number;
  onApplyPrice: (price: number) => void;
  /** Recebe a ficha atual a cada mudança; null enquanto a salva ainda carrega. */
  onChange: (costs: ProductCosts | null) => void;
};

const money = (n: number) => `R$ ${n.toFixed(2).replace(".", ",")}`;
const toNumber = (v: string) => Number(v.replace(",", "."));
const LEVEL_CLASS: Record<PricingLevel, string> = {
  good: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700",
  warn: "border-amber-500/40 bg-amber-500/10 text-amber-700",
  bad: "border-destructive/40 bg-destructive/10 text-destructive",
};
const LEVEL_LABEL: Record<PricingLevel, string> = { good: "dentro da meta", warn: "pouco acima da meta", bad: "acima da meta" };

function Indicator({ label, value, level, hint }: { label: string; value: string; level: PricingLevel | null; hint?: string }) {
  return (
    <div className={cn("rounded-lg border p-3", level ? LEVEL_CLASS[level] : "border-border text-muted-foreground")}>
      <p className="text-xs">{label}</p>
      <p className="text-lg font-bold leading-tight">{value}</p>
      {hint && <p className="text-xs">{hint}</p>}
    </div>
  );
}

/** Ficha técnica e simulador de preço do produto. Uso interno: só dono e gerente. */
export function PricingSection({ productId, price, onApplyPrice, onChange }: Props) {
  const { ingredients } = useIngredients();
  const { data: saved, isLoading, isFetching, isError } = useProductCosts(productId);
  const [rows, setRows] = useState<RecipeRow[]>([]);
  const [targetCmv, setTargetCmv] = useState(DEFAULT_TARGET_CMV);
  const [ready, setReady] = useState(!productId);
  const [ingredientId, setIngredientId] = useState("");
  const [qty, setQty] = useState("");
  const [customName, setCustomName] = useState("");
  const [customValue, setCustomValue] = useState("");

  useEffect(() => {
    // Carrega uma vez, com dados frescos: uma atualização posterior não apaga o que está em edição
    if (!productId || !saved || isFetching || ready) return;
    setRows(saved.rows);
    setTargetCmv(saved.targetCmv);
    setReady(true);
  }, [productId, saved, isFetching, ready]);

  useEffect(() => {
    onChange(ready ? { rows, targetCmv } : null);
  }, [ready, rows, targetCmv]); // eslint-disable-line react-hooks/exhaustive-deps

  if (productId && isError) return <p className="text-sm text-destructive">Não foi possível carregar os custos deste produto.</p>;
  if (productId && (isLoading || !ready)) return <p className="text-sm text-muted-foreground">Carregando custos...</p>;

  const byId = new Map(ingredients.map((i) => [i.id, i]));
  // Insumo cadastrado mostra sempre o preço atual do cadastro
  const view = rows.map((r) => {
    const ing = r.ingredient_id ? byId.get(r.ingredient_id) : undefined;
    return { ...r, unit_cost: ing ? Number(ing.cost_per_unit) : r.unit_cost, name: ing?.name ?? r.custom_name ?? "Insumo", unit: ing?.unit ?? "" };
  });
  const totalCost = view.reduce((sum, r) => sum + rowTotal(r), 0);
  const target = toNumber(targetCmv);
  const suggested = suggestedPrice(totalCost, target);
  const cmv = realCmvPercent(totalCost, price);
  const level = totalCost > 0 ? cmvLevel(cmv, target > 0 ? target : 100) : null;
  const profit = grossProfit(totalCost, price);
  const margin = profitMarginPercent(totalCost, price);
  const available = ingredients.filter((i) => !rows.some((r) => r.ingredient_id === i.id));

  const addIngredient = () => {
    const ing = byId.get(ingredientId);
    const quantity = toNumber(qty);
    if (!ing) return toast.error("Escolha um insumo");
    if (!(quantity > 0)) return toast.error("Informe a quantidade usada na receita");
    setRows([...rows, { key: crypto.randomUUID(), ingredient_id: ing.id, custom_name: null, quantity: String(quantity), unit_cost: Number(ing.cost_per_unit) }]);
    setIngredientId("");
    setQty("");
  };

  const addCustom = () => {
    const name = customName.trim();
    const value = toNumber(customValue);
    if (!name) return toast.error("Informe o nome do custo avulso");
    if (!(value >= 0) || customValue.trim() === "") return toast.error("Informe o valor do custo avulso");
    setRows([...rows, { key: crypto.randomUUID(), ingredient_id: null, custom_name: name.slice(0, 80), quantity: "1", unit_cost: value }]);
    setCustomName("");
    setCustomValue("");
  };

  return (
    <section aria-label="Custos e Precificação" className="space-y-4">
      <div>
        <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Calculator className="h-4 w-4 text-primary" /> Custos e Precificação (Uso Interno)
        </h4>
        <p className="text-xs text-muted-foreground">Só dono e gerente veem. Nada daqui aparece no cardápio do cliente.</p>
      </div>

      <div className="space-y-2">
        <Label>Insumos do prato</Label>
        {view.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum insumo ou custo lançado.</p>
        ) : (
          <ul className="space-y-2">
            {view.map((r) => (
              <li key={r.key} className="flex items-center gap-2 rounded-lg border border-border/60 bg-secondary/30 p-2">
                <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                  {r.name}{!r.ingredient_id && <span className="text-xs text-muted-foreground"> · avulso</span>}
                </span>
                {r.ingredient_id ? (
                  <>
                    <Input
                      aria-label={`Quantidade de ${r.name}`}
                      inputMode="decimal"
                      value={r.quantity}
                      onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, quantity: e.target.value.replace(",", ".").replace(/[^\d.]/g, "") } : x)))}
                      className="h-8 w-20 text-center"
                    />
                    <span className="w-8 text-xs text-muted-foreground">{r.unit}</span>
                  </>
                ) : null}
                <span className="w-20 text-right text-sm font-medium text-foreground">{money(rowTotal(r))}</span>
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`Remover ${r.name}`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex gap-2">
          <Select value={ingredientId} onValueChange={setIngredientId}>
            <SelectTrigger aria-label="Insumo cadastrado" className="h-9 flex-1 text-sm"><SelectValue placeholder="Insumo cadastrado..." /></SelectTrigger>
            <SelectContent>
              {available.map((i) => (
                <SelectItem key={i.id} value={i.id}>{i.name} ({money(Number(i.cost_per_unit))}/{i.unit})</SelectItem>
              ))}
              {available.length === 0 && <div className="px-3 py-2 text-sm text-muted-foreground">Nenhum insumo disponível. Cadastre em Insumos / Custos.</div>}
            </SelectContent>
          </Select>
          <Input aria-label="Quantidade usada" inputMode="decimal" placeholder="Qtd. (0,400)" value={qty} onChange={(e) => setQty(e.target.value)} className="h-9 w-28" />
          <Button type="button" size="sm" variant="outline" className="h-9 gap-1" onClick={addIngredient}><Plus className="h-4 w-4" /> Insumo</Button>
        </div>
        <div className="flex gap-2">
          <Input aria-label="Nome do custo avulso" placeholder="Custo avulso (ex.: Embalagem)" maxLength={80} value={customName} onChange={(e) => setCustomName(e.target.value)} className="h-9 flex-1" />
          <Input aria-label="Valor do custo avulso" inputMode="decimal" placeholder="R$ 1,50" value={customValue} onChange={(e) => setCustomValue(e.target.value)} className="h-9 w-28" />
          <Button type="button" size="sm" variant="outline" className="h-9 gap-1" onClick={addCustom}><Plus className="h-4 w-4" /> Avulso</Button>
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-border bg-muted/40 p-3">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Custo Total dos Insumos</span>
          <span className="text-lg font-bold text-foreground">{money(totalCost)}</span>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="target-cmv">CMV Desejado (%)</Label>
            <Input id="target-cmv" inputMode="decimal" value={targetCmv} onChange={(e) => setTargetCmv(e.target.value.replace(/[^\d.,]/g, "").slice(0, 5))} className="h-9 w-24" />
          </div>
          <Button type="button" size="sm" className="h-9" disabled={suggested == null} onClick={() => suggested != null && onApplyPrice(suggested)}>
            Aplicar Preço Sugerido
          </Button>
          <span className="pb-2 text-sm text-muted-foreground">
            {suggested != null ? `Sugerido: ${money(suggested)}` : "Lance os custos para ver o preço sugerido"}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Indicator label="CMV Real" value={cmv != null && totalCost > 0 ? `${cmv.toFixed(1).replace(".", ",")}%` : "—"} level={level} hint={level ? LEVEL_LABEL[level] : undefined} />
          <Indicator label="Lucro Bruto por unidade" value={price > 0 ? money(profit) : "—"} level={price > 0 && totalCost > 0 ? (profit > 0 ? level : "bad") : null} />
          <Indicator label="Margem de Lucro" value={margin != null && totalCost > 0 ? `${margin.toFixed(1).replace(".", ",")}%` : "—"} level={level} />
        </div>
        <p className="text-xs text-muted-foreground">Calculado com o Preço de Venda digitado acima. Verde: CMV dentro da meta; amarelo: até 5 pontos acima; vermelho: acima disso.</p>
      </div>
    </section>
  );
}
