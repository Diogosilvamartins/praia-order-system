import { useState } from "react";
import { motion } from "framer-motion";
import { AppLayout } from "@/components/AppLayout";
import { useMenuItems, DbMenuItem } from "@/hooks/use-menu-items";
import { useCategories, type PreparationArea } from "@/hooks/use-categories";
import { CategoryManager } from "@/components/CategoryManager";
import { cn } from "@/lib/utils";
import { Search, Plus, Pencil, Trash2, Check, Tags, Sparkles, Loader2, Calculator } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { PricingSection } from "@/components/PricingSection";
import { FeatureGate } from "@/components/FeatureGate";
import { usePlan, useAiUsage } from "@/hooks/use-plan";
import { Link } from "react-router-dom";
import { IngredientCostsDialog } from "@/components/IngredientCostsDialog";
import { saveProductCosts, type ProductCosts } from "@/hooks/use-product-costs";
import { useQueryClient } from "@tanstack/react-query";
import { MenuItemImageUpload } from "@/components/MenuItemImageUpload";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.05 } },
};

const item = {
  hidden: { opacity: 0, scale: 0.95 },
  show: { opacity: 1, scale: 1 },
};

type FormData = {
  name: string;
  description: string;
  price: string;
  category_id: string;
  available: boolean;
  allows_meat_doneness: boolean;
  preparation_area: PreparationArea;
  image: string | null;
};

const emptyForm: FormData = {
  name: "",
  description: "",
  price: "",
  category_id: "",
  available: true,
  allows_meat_doneness: false,
  preparation_area: "cozinha",
  image: null,
};

export default function Cardapio() {
  const { menuItems, isLoading, toggleAvailability, createItem, updateItem, deleteItem } = useMenuItems();
  const { categories: tenantCategories } = useCategories();
  const { tenantId } = useTenant();
  const plan = usePlan();
  const hasAi = plan.has("ai");
  const aiUsage = useAiUsage(hasAi);
  const [generatingDescription, setGeneratingDescription] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [ingredientsOpen, setIngredientsOpen] = useState(false);
  const queryClient = useQueryClient();
  // Ficha técnica em edição no formulário; null enquanto a salva ainda carrega
  const [costs, setCosts] = useState<ProductCosts | null>(null);
  const categories = [
    { key: "todos", label: "Todos", emoji: "🏖️" },
    ...tenantCategories.map((c) => ({ key: c.id, label: c.name, emoji: c.emoji })),
  ];
  const [activeCategory, setActiveCategory] = useState("todos");
  const [search, setSearch] = useState("");

  // Dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DbMenuItem | null>(null);
  const [form, setForm] = useState<FormData>(emptyForm);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<DbMenuItem | null>(null);

  const filtered = menuItems.filter((mi) => {
    const matchCategory = activeCategory === "todos" || mi.category_id === activeCategory;
    const matchSearch = mi.name.toLowerCase().includes(search.toLowerCase());
    return matchCategory && matchSearch;
  });

  const openCreate = () => {
    setEditingItem(null);
    const categoryId = activeCategory !== "todos" ? activeCategory : tenantCategories[0]?.id ?? "";
    const category = tenantCategories.find((c) => c.id === categoryId);
    setForm({ ...emptyForm, category_id: categoryId, preparation_area: category?.preparation_area ?? "cozinha" });
    setDialogOpen(true);
  };

  const openEdit = (mi: DbMenuItem) => {
    setEditingItem(mi);
    setForm({
      name: mi.name,
      description: mi.description,
      price: String(mi.price),
      category_id: mi.category_id ?? "",
      available: mi.available,
      allows_meat_doneness: mi.allows_meat_doneness,
      preparation_area: mi.preparation_area,
      image: mi.image,
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    const trimmedName = form.name.trim();
    const trimmedDesc = form.description.trim();
    const price = parseFloat(form.price);

    if (!trimmedName) {
      toast.error("Nome é obrigatório");
      return;
    }
    if (trimmedName.length > 100) {
      toast.error("Nome deve ter no máximo 100 caracteres");
      return;
    }
    if (!form.category_id) {
      toast.error("Escolha uma categoria");
      return;
    }
    if (isNaN(price) || price < 0) {
      toast.error("Preço inválido");
      return;
    }
    if (trimmedDesc.length > 500) {
      toast.error("Descrição deve ter no máximo 500 caracteres");
      return;
    }

    let productId = editingItem?.id ?? null;
    try {
      if (editingItem) {
        await updateItem.mutateAsync({
          id: editingItem.id,
          name: trimmedName,
          description: trimmedDesc,
          price,
          category_id: form.category_id,
          available: form.available,
          allows_meat_doneness: form.allows_meat_doneness,
          preparation_area: form.preparation_area,
          image: form.image,
        });
      } else {
        productId = await createItem.mutateAsync({
          name: trimmedName,
          description: trimmedDesc,
          price,
          category_id: form.category_id,
          available: form.available,
          allows_meat_doneness: form.allows_meat_doneness,
          preparation_area: form.preparation_area,
          image: form.image,
        });
      }
    } catch {
      toast.error("Erro ao salvar item");
      return;
    }
    try {
      if (productId && costs && plan.has("stock")) {
        await saveProductCosts(productId, costs);
        queryClient.invalidateQueries({ queryKey: ["product-costs", productId] });
        queryClient.invalidateQueries({ queryKey: ["recipe-costs"] });
      }
      toast.success(editingItem ? "Item atualizado!" : "Item criado!");
      setDialogOpen(false);
    } catch {
      toast.error("O item foi salvo, mas os custos não. Abra o item e confira a ficha técnica.");
      setDialogOpen(false);
    }
  };

  const handleGenerateDescription = async () => {
    if (!form.name.trim() || !tenantId || generatingDescription) return;
    setGeneratingDescription(true);
    try {
      const { data, error } = await supabase.functions.invoke("generate-menu-description", {
        body: {
          tenant_id: tenantId,
          name: form.name.trim(),
          category_id: form.category_id || null,
          previous_description: form.description.trim() || null,
        },
      });
      if (error) {
        // O motivo (plano ou limite do mês) vem no corpo da resposta
        const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
        if (body?.code === "plan_required" || body?.code === "ai_limit") {
          toast.error(body.error, { duration: 10000 });
          aiUsage.refetch();
          return;
        }
        throw error;
      }
      const description = (data as { description?: string } | null)?.description;
      if (!description) throw new Error("Descrição vazia");
      setForm((current) => ({ ...current, description }));
      aiUsage.refetch();
      toast.success("Descrição gerada! Você pode editá-la antes de salvar.");
    } catch {
      toast.error("Não foi possível gerar a descrição. Tente novamente.");
    } finally {
      setGeneratingDescription(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteItem.mutateAsync(deleteTarget.id);
      toast.success("Item excluído!");
      setDeleteTarget(null);
    } catch {
      toast.error("Erro ao excluir item");
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-3xl font-display font-bold text-foreground">Cardápio</h1>
            <p className="text-muted-foreground mt-1">Gerencie os itens do cardápio 🌴</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {plan.has("stock") && (
              <Button variant="outline" onClick={() => setIngredientsOpen(true)} className="gap-2">
                <Calculator className="h-4 w-4" /> Insumos / Custos
              </Button>
            )}
            <Button variant="outline" onClick={() => setCategoriesOpen(true)} className="gap-2">
              <Tags className="h-4 w-4" /> Categorias
            </Button>
            <Button onClick={openCreate} className="gap-2">
              <Plus className="h-4 w-4" /> Novo Item
            </Button>
          </div>
        </div>

        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Buscar item..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-card border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition"
          />
        </div>

        <div className="flex gap-2 flex-wrap">
          {categories.map((cat) => (
            <button
              key={cat.key}
              onClick={() => setActiveCategory(cat.key)}
              className={cn(
                "px-4 py-2 rounded-full text-sm font-medium transition-all duration-200",
                activeCategory === cat.key
                  ? "bg-primary text-primary-foreground shadow-md"
                  : "bg-card text-muted-foreground hover:bg-secondary border border-border"
              )}
            >
              {cat.emoji} {cat.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <p className="text-muted-foreground">Carregando cardápio...</p>
        ) : (
          <motion.div
            variants={container}
            initial="hidden"
            animate="show"
            key={activeCategory + search}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {filtered.map((menuItem) => (
              <motion.div
                key={menuItem.id}
                variants={item}
                className="glass rounded-xl p-5 hover:shadow-lg transition-all duration-200 group"
              >
                {menuItem.image && (
                  <div className="h-32 -mx-5 -mt-5 mb-3 overflow-hidden rounded-t-xl">
                    <img src={menuItem.image} alt={menuItem.name} className="w-full h-full object-cover" />
                  </div>
                )}
                <div className="flex justify-between items-start">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                      {menuItem.name}
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{menuItem.description}</p>
                  </div>
                  <span className="text-lg font-bold text-accent ml-3 whitespace-nowrap">
                    R$ {Number(menuItem.price).toFixed(2)}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={menuItem.available}
                      onCheckedChange={(checked) =>
                        toggleAvailability.mutate({ id: menuItem.id, available: checked })
                      }
                    />
                    <span className={cn(
                      "text-xs",
                      menuItem.available ? "text-foreground" : "text-destructive"
                    )}>
                      {menuItem.available ? "Disponível" : "Indisponível"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => openEdit(menuItem)}
                      className="p-2 rounded-lg hover:bg-secondary transition text-muted-foreground hover:text-foreground"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setDeleteTarget(menuItem)}
                      className="p-2 rounded-lg hover:bg-destructive/10 transition text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </motion.div>
            ))}
            {filtered.length === 0 && (
              <p className="col-span-full text-center text-muted-foreground py-10">Nenhum item encontrado.</p>
            )}
          </motion.div>
        )}
      </div>

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingItem ? "Editar Item" : "Novo Item"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            <MenuItemImageUpload
              value={form.image}
              onChange={(url) => setForm({ ...form, image: url })}
            />
            <div>
              <label className="text-sm font-medium text-foreground">Nome *</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                maxLength={100}
                className="w-full mt-1 px-3 py-2.5 rounded-xl bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition"
                placeholder="Nome do item"
              />
            </div>
            <div>
              <label htmlFor="menu-item-description" className="text-sm font-medium text-foreground">Descrição</label>
              <div className="relative">
                <textarea
                  id="menu-item-description"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  maxLength={500}
                  rows={3}
                  disabled={generatingDescription}
                  aria-busy={generatingDescription}
                  className="w-full mt-1 px-3 py-2.5 rounded-xl bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition resize-none disabled:opacity-70"
                  placeholder={generatingDescription ? "Gerando uma descrição apetitosa..." : "Descrição do item"}
                />
                {generatingDescription && (
                  <Loader2 aria-label="Gerando descrição" className="absolute right-3 top-4 h-4 w-4 animate-spin text-primary" />
                )}
              </div>
              {!plan.isLoading && !hasAi ? (
                <p className="mt-1.5 text-xs text-muted-foreground flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Descrições com IA fazem parte do plano Profissional.
                  <Link to="/assinatura" className="text-primary font-medium underline">Fazer Upgrade de Plano</Link>
                </p>
              ) : (
              <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleGenerateDescription}
                disabled={!form.name.trim() || !tenantId || generatingDescription || aiUsage.left === 0}
                className="mt-1 gap-2 px-0 text-primary hover:text-primary"
              >
                {generatingDescription ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {generatingDescription ? "Gerando descrição..." : "Gerar descrição com IA"}
              </Button>
              {aiUsage.limit !== null && (
                <p className="text-xs text-muted-foreground">
                  {aiUsage.used} de {aiUsage.limit} usos de IA neste mês.
                  {aiUsage.left === 0 && <> <Link to="/assinatura" className="text-primary font-medium underline">Fazer Upgrade de Plano</Link></>}
                </p>
              )}
              </>
              )}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="menu-item-price" className="text-sm font-medium text-foreground">Preço de Venda (R$) *</label>
                <input
                  id="menu-item-price"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  className="w-full mt-1 px-3 py-2.5 rounded-xl bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition"
                  placeholder="0.00"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-foreground">Categoria *</label>
                <Select
                  value={form.category_id}
                  onValueChange={(v) => {
                    const category = tenantCategories.find((c) => c.id === v);
                    setForm({ ...form, category_id: v, preparation_area: category?.preparation_area ?? form.preparation_area });
                  }}
                >
                  <SelectTrigger className="mt-1 rounded-xl">
                    <SelectValue placeholder="Escolha" />
                  </SelectTrigger>
                  <SelectContent>
                    {tenantCategories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>
                        {cat.emoji} {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <label htmlFor="menu-item-preparation-area" className="text-sm font-medium text-foreground">Quem cuida deste produto? *</label>
              <Select
                value={form.preparation_area}
                onValueChange={(v) => setForm({ ...form, preparation_area: v as PreparationArea })}
              >
                <SelectTrigger id="menu-item-preparation-area" className="mt-1 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cozinha">Cozinha</SelectItem>
                  <SelectItem value="bar">Bar</SelectItem>
                  <SelectItem value="garcom">Retirada pelo garçom</SelectItem>
                </SelectContent>
              </Select>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Em Retirada pelo garçom, o item aparece para o garçom e não entra nas filas da Cozinha ou do Bar.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Switch
                checked={form.available}
                onCheckedChange={(checked) => setForm({ ...form, available: checked })}
              />
              <span className="text-sm text-foreground">Disponível</span>
            </div>
            <div className="flex items-center gap-3">
              <Switch id="menu-meat-doneness" checked={form.allows_meat_doneness} onCheckedChange={checked => setForm({ ...form, allows_meat_doneness: checked })} />
              <label htmlFor="menu-meat-doneness" className="text-sm text-foreground">Permitir escolha do ponto da carne</label>
            </div>

            <div className="border-t border-border pt-4">
              <FeatureGate feature="stock">
                <PricingSection
                  key={editingItem?.id ?? "new"}
                  productId={editingItem?.id ?? null}
                  price={parseFloat(form.price) || 0}
                  onApplyPrice={(value) => setForm((current) => ({ ...current, price: value.toFixed(2) }))}
                  onChange={setCosts}
                />
              </FeatureGate>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Cancelar
              </Button>
              <Button
                onClick={handleSave}
                disabled={createItem.isPending || updateItem.isPending}
                className="gap-2"
              >
                <Check className="h-4 w-4" />
                {editingItem ? "Salvar" : "Criar"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <CategoryManager open={categoriesOpen} onOpenChange={setCategoriesOpen} />
      <IngredientCostsDialog open={ingredientsOpen} onOpenChange={setIngredientsOpen} />

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir item</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir <strong>{deleteTarget?.name}</strong>? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
