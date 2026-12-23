import { useState } from "react";
import { motion } from "framer-motion";
import { AppLayout } from "@/components/AppLayout";
import { useIngredients, Ingredient } from "@/hooks/use-ingredients";
import { cn } from "@/lib/utils";
import { Search, Plus, Pencil, Trash2, Check, AlertTriangle, Package, PackagePlus, FileUp } from "lucide-react";
import { FeatureGate } from "@/components/FeatureGate";
import { StockEntryDialog } from "@/components/StockEntryDialog";
import { PurchaseImportDialog } from "@/components/PurchaseImportDialog";
import { isLowStock } from "@/lib/stock";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";

const unitOptions = [
  { value: "un", label: "Unidade" },
  { value: "kg", label: "Quilograma (kg)" },
  { value: "g", label: "Grama (g)" },
  { value: "L", label: "Litro (L)" },
  { value: "ml", label: "Mililitro (ml)" },
  { value: "fatia", label: "Fatia" },
  { value: "folha", label: "Folha" },
  { value: "pacote", label: "Pacote" },
];

type FormData = {
  name: string;
  unit: string;
  cost_per_unit: string;
  stock_quantity: string;
  min_stock: string;
  expiry_date: string;
};

const emptyForm: FormData = {
  name: "",
  unit: "un",
  cost_per_unit: "",
  stock_quantity: "",
  min_stock: "",
  expiry_date: "",
};

function EstoqueContent() {
  const { ingredients, isLoading, createIngredient, updateIngredient, deleteIngredient } = useIngredients();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"todos" | "baixo" | "vencido">("todos");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Ingredient | null>(null);
  const [form, setForm] = useState<FormData>(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState<Ingredient | null>(null);
  const [entryTarget, setEntryTarget] = useState<Ingredient | null>(null);

  const today = new Date().toISOString().split("T")[0];

  const filtered = ingredients.filter((ing) => {
    const matchSearch = ing.name.toLowerCase().includes(search.toLowerCase());
    if (filter === "baixo") return matchSearch && isLowStock(ing);
    if (filter === "vencido") return matchSearch && ing.expiry_date && ing.expiry_date <= today;
    return matchSearch;
  });

  const lowStockCount = ingredients.filter(isLowStock).length;
  const expiredCount = ingredients.filter((i) => i.expiry_date && i.expiry_date <= today).length;

  const openCreate = () => {
    setEditingItem(null);
    setForm(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = (ing: Ingredient) => {
    setEditingItem(ing);
    setForm({
      name: ing.name,
      unit: ing.unit,
      cost_per_unit: String(ing.cost_per_unit),
      stock_quantity: String(ing.stock_quantity),
      min_stock: String(ing.min_stock),
      expiry_date: ing.expiry_date || "",
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    const name = form.name.trim();
    if (!name) { toast.error("Nome é obrigatório"); return; }
    const cost_per_unit = parseFloat(form.cost_per_unit) || 0;
    const stock_quantity = parseFloat(form.stock_quantity) || 0;
    const min_stock = parseFloat(form.min_stock) || 0;

    try {
      const payload = {
        name,
        unit: form.unit,
        cost_per_unit,
        stock_quantity,
        min_stock,
        expiry_date: form.expiry_date || null,
      };
      if (editingItem) {
        await updateIngredient.mutateAsync({ id: editingItem.id, ...payload });
        toast.success("Ingrediente atualizado!");
      } else {
        await createIngredient.mutateAsync(payload);
        toast.success("Ingrediente criado!");
      }
      setDialogOpen(false);
    } catch {
      toast.error("Erro ao salvar");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteIngredient.mutateAsync(deleteTarget.id);
      toast.success("Ingrediente excluído!");
      setDeleteTarget(null);
    } catch {
      toast.error("Erro ao excluir. Verifique se não está em uso numa receita.");
    }
  };

  const isExpired = (d: string | null) => d && d <= today;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-3xl font-display font-bold text-foreground">Estoque</h1>
            <p className="text-muted-foreground mt-1">Insumos, custos e validade 📦 A baixa é automática quando o pedido entra em preparo.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setImportOpen(true)} className="gap-2">
              <FileUp className="h-4 w-4" /> Importar Compra (XML / Cupom Fiscal)
            </Button>
            <Button onClick={openCreate} className="gap-2">
              <Plus className="h-4 w-4" /> Novo Ingrediente
            </Button>
          </div>
          <PurchaseImportDialog open={importOpen} onClose={() => setImportOpen(false)} ingredients={ingredients} />
        </div>

        {/* Alert cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-card rounded-xl border border-border p-4 flex items-center gap-3">
            <Package className="h-8 w-8 text-primary" />
            <div>
              <p className="text-2xl font-bold text-foreground">{ingredients.length}</p>
              <p className="text-xs text-muted-foreground">Ingredientes</p>
            </div>
          </div>
          <button
            onClick={() => setFilter(filter === "baixo" ? "todos" : "baixo")}
            className={cn(
              "bg-card rounded-xl border p-4 flex items-center gap-3 text-left transition-all",
              filter === "baixo" ? "border-primary ring-2 ring-primary/20" : "border-border",
              lowStockCount > 0 && "border-yellow-500/50"
            )}
          >
            <AlertTriangle className={cn("h-8 w-8", lowStockCount > 0 ? "text-yellow-500" : "text-muted-foreground")} />
            <div>
              <p className="text-2xl font-bold text-foreground">{lowStockCount}</p>
              <p className="text-xs text-muted-foreground">Estoque baixo</p>
            </div>
          </button>
          <button
            onClick={() => setFilter(filter === "vencido" ? "todos" : "vencido")}
            className={cn(
              "bg-card rounded-xl border p-4 flex items-center gap-3 text-left transition-all",
              filter === "vencido" ? "border-primary ring-2 ring-primary/20" : "border-border",
              expiredCount > 0 && "border-destructive/50"
            )}
          >
            <AlertTriangle className={cn("h-8 w-8", expiredCount > 0 ? "text-destructive" : "text-muted-foreground")} />
            <div>
              <p className="text-2xl font-bold text-foreground">{expiredCount}</p>
              <p className="text-xs text-muted-foreground">Vencidos</p>
            </div>
          </button>
        </div>

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Buscar ingrediente..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-card border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition"
          />
        </div>

        {/* Table */}
        {isLoading ? (
          <p className="text-muted-foreground">Carregando estoque...</p>
        ) : (
          <div className="bg-card rounded-xl border border-border overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="px-4 py-3 font-medium text-muted-foreground">Nome</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Unidade</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground text-right">Custo/Un</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground text-right">Estoque Atual</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground text-right">Estoque Mínimo</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Validade</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Status</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((ing) => (
                  <motion.tr
                    key={ing.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="border-b border-border/50 hover:bg-secondary/30 transition"
                  >
                    <td className="px-4 py-3 font-medium text-foreground">{ing.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{ing.unit}</td>
                    <td className="px-4 py-3 text-right text-foreground">R$ {Number(ing.cost_per_unit).toFixed(2)}</td>
                    <td className={cn("px-4 py-3 text-right font-medium", isLowStock(ing) ? "text-yellow-500" : "text-foreground")}>
                      {Number(ing.stock_quantity).toLocaleString("pt-BR", { maximumFractionDigits: 3 })}
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground">
                      {Number(ing.min_stock).toLocaleString("pt-BR", { maximumFractionDigits: 3 })}
                    </td>
                    <td className="px-4 py-3">
                      {ing.expiry_date ? (
                        <span className={cn("text-sm", isExpired(ing.expiry_date) ? "text-destructive font-medium" : "text-muted-foreground")}>
                          {new Date(ing.expiry_date + "T12:00:00").toLocaleDateString("pt-BR")}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        {isLowStock(ing) && <Badge variant="secondary" className="text-yellow-600 bg-yellow-100 dark:bg-yellow-900/30 text-xs">Baixo</Badge>}
                        {isExpired(ing.expiry_date) && <Badge variant="destructive" className="text-xs">Vencido</Badge>}
                        {!isLowStock(ing) && !isExpired(ing.expiry_date) && <Badge variant="secondary" className="text-xs">OK</Badge>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="outline" size="sm" className="gap-1" aria-label={`Entrada de estoque de ${ing.name}`} onClick={() => setEntryTarget(ing)}>
                          <PackagePlus className="h-4 w-4" /> Entrada
                        </Button>
                        <button onClick={() => openEdit(ing)} className="p-2 rounded-lg hover:bg-secondary transition text-muted-foreground hover:text-foreground">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button onClick={() => setDeleteTarget(ing)} className="p-2 rounded-lg hover:bg-destructive/10 transition text-muted-foreground hover:text-destructive">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </motion.tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={8} className="text-center py-10 text-muted-foreground">Nenhum ingrediente encontrado.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingItem ? "Editar Ingrediente" : "Novo Ingrediente"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            <div>
              <label className="text-sm font-medium text-foreground">Nome *</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full mt-1 px-3 py-2.5 rounded-xl bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition"
                placeholder="Ex: Pão de hambúrguer"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium text-foreground">Unidade *</label>
                <Select value={form.unit} onValueChange={(v) => setForm({ ...form, unit: v })}>
                  <SelectTrigger className="mt-1 rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {unitOptions.map((u) => (
                      <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium text-foreground">Custo por unidade (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.cost_per_unit}
                  onChange={(e) => setForm({ ...form, cost_per_unit: e.target.value })}
                  className="w-full mt-1 px-3 py-2.5 rounded-xl bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition"
                  placeholder="0.00"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium text-foreground">Estoque atual</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.stock_quantity}
                  onChange={(e) => setForm({ ...form, stock_quantity: e.target.value })}
                  className="w-full mt-1 px-3 py-2.5 rounded-xl bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition"
                  placeholder="0"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-foreground">Estoque mínimo</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.min_stock}
                  onChange={(e) => setForm({ ...form, min_stock: e.target.value })}
                  className="w-full mt-1 px-3 py-2.5 rounded-xl bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition"
                  placeholder="0"
                />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-foreground">Data de validade</label>
              <input
                type="date"
                value={form.expiry_date}
                onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                className="w-full mt-1 px-3 py-2.5 rounded-xl bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancelar</Button>
              <Button onClick={handleSave} disabled={createIngredient.isPending || updateIngredient.isPending} className="gap-2">
                <Check className="h-4 w-4" />
                {editingItem ? "Salvar" : "Criar"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <StockEntryDialog ingredient={entryTarget} onClose={() => setEntryTarget(null)} />

      {/* Delete */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir ingrediente</AlertDialogTitle>
            <AlertDialogDescription>
              Excluir <strong>{deleteTarget?.name}</strong>? Se estiver em uso numa receita, a exclusão falhará.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}

export default function Estoque() {
  return <FeatureGate feature="stock" layout><EstoqueContent /></FeatureGate>;
}
