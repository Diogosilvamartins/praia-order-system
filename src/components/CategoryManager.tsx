import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Category, CategoryInput, PreparationArea, useCategories } from "@/hooks/use-categories";

const emptyDraft: CategoryInput = { name: "", emoji: "🍴", preparation_area: "cozinha" };

function saveError(error: unknown) {
  const code = (error as { code?: string })?.code;
  if (code === "23505") return "Já existe uma categoria com esse nome";
  if (code === "23503") return "Há itens nesta categoria. Mova ou exclua os itens antes";
  return "Não foi possível salvar a categoria";
}

function CategoryFields({
  value,
  onChange,
  label,
}: {
  value: CategoryInput;
  onChange: (next: CategoryInput) => void;
  label: string;
}) {
  return (
    <>
      <Input
        aria-label={`Emoji ${label}`}
        value={value.emoji}
        maxLength={4}
        onChange={(e) => onChange({ ...value, emoji: e.target.value })}
        className="w-14 text-center px-1"
      />
      <Input
        aria-label={`Nome ${label}`}
        value={value.name}
        maxLength={40}
        placeholder="Nome da categoria"
        onChange={(e) => onChange({ ...value, name: e.target.value })}
        className="flex-1 min-w-0"
      />
      <Select
        value={value.preparation_area}
        onValueChange={(v) => onChange({ ...value, preparation_area: v as PreparationArea })}
      >
        <SelectTrigger aria-label={`Preparo ${label}`} className="w-28 shrink-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="cozinha">Cozinha</SelectItem>
          <SelectItem value="bar">Bar</SelectItem>
        </SelectContent>
      </Select>
    </>
  );
}

function CategoryRow({ category, isFirst, isLast }: { category: Category; isFirst: boolean; isLast: boolean }) {
  const { updateCategory, setCategoryActive, moveCategory, deleteCategory } = useCategories();
  const [draft, setDraft] = useState<CategoryInput>(category);

  useEffect(() => {
    setDraft({ name: category.name, emoji: category.emoji, preparation_area: category.preparation_area });
  }, [category.name, category.emoji, category.preparation_area]);

  const changed =
    draft.name.trim() !== category.name ||
    draft.emoji.trim() !== category.emoji ||
    draft.preparation_area !== category.preparation_area;

  const save = async () => {
    if (!draft.name.trim()) return toast.error("Informe o nome da categoria");
    try {
      await updateCategory.mutateAsync({
        id: category.id,
        name: draft.name.trim(),
        emoji: draft.emoji.trim() || "🍴",
        preparation_area: draft.preparation_area,
      });
      toast.success("Categoria salva!");
    } catch (error) {
      toast.error(saveError(error));
    }
  };

  const toggleActive = async (is_active: boolean) => {
    try {
      await setCategoryActive.mutateAsync({ id: category.id, is_active });
      toast.success(is_active ? "Categoria ativada!" : "Categoria desativada!");
    } catch (error) {
      toast.error(saveError(error));
    }
  };

  const move = async (direction: -1 | 1) => {
    try {
      await moveCategory.mutateAsync({ id: category.id, direction });
    } catch (error) {
      toast.error(saveError(error));
    }
  };

  const remove = async () => {
    try {
      await deleteCategory.mutateAsync(category.id);
      toast.success("Categoria excluída!");
    } catch (error) {
      toast.error(saveError(error));
    }
  };

  return (
    <div className={`flex flex-wrap items-center gap-2 ${category.is_active ? "" : "opacity-60"}`}>
      <div className="flex shrink-0">
        <Button
          size="icon"
          variant="ghost"
          aria-label={`Subir ${category.name}`}
          disabled={isFirst || moveCategory.isPending}
          onClick={() => move(-1)}
          className="h-9 w-7"
        >
          <ArrowUp className="h-4 w-4" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label={`Descer ${category.name}`}
          disabled={isLast || moveCategory.isPending}
          onClick={() => move(1)}
          className="h-9 w-7"
        >
          <ArrowDown className="h-4 w-4" />
        </Button>
      </div>
      <CategoryFields value={draft} onChange={setDraft} label={category.name} />
      <Switch
        aria-label={`Ativa ${category.name}`}
        checked={category.is_active}
        disabled={setCategoryActive.isPending}
        onCheckedChange={toggleActive}
      />
      <Button
        size="icon"
        variant="outline"
        aria-label={`Salvar ${category.name}`}
        disabled={!changed || updateCategory.isPending}
        onClick={save}
      >
        <Check className="h-4 w-4" />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={`Excluir ${category.name}`}
        disabled={deleteCategory.isPending}
        onClick={remove}
        className="text-muted-foreground hover:text-destructive"
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

export function CategoryManager({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { categories, createCategory } = useCategories();
  const [draft, setDraft] = useState<CategoryInput>(emptyDraft);

  const add = async () => {
    if (!draft.name.trim()) return toast.error("Informe o nome da categoria");
    try {
      await createCategory.mutateAsync({
        name: draft.name.trim(),
        emoji: draft.emoji.trim() || "🍴",
        preparation_area: draft.preparation_area,
      });
      setDraft(emptyDraft);
      toast.success("Categoria criada!");
    } catch (error) {
      toast.error(saveError(error));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Categorias do cardápio</DialogTitle>
          <DialogDescription>
            Cada categoria vale só para este estabelecimento. Use as setas para mudar a ordem e a chave para ativar ou desativar: categoria desativada some do cardápio do cliente e da venda. O destino da categoria é usado como sugestão para novos produtos; você pode escolher Cozinha, Bar ou Retirada pelo garçom em cada produto.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {categories.map((c, index) => (
            <CategoryRow key={c.id} category={c} isFirst={index === 0} isLast={index === categories.length - 1} />
          ))}
          {categories.length === 0 && (
            <p className="text-sm text-muted-foreground py-4 text-center">Nenhuma categoria cadastrada.</p>
          )}
        </div>
        <div className="border-t border-border pt-4 space-y-2">
          <p className="text-sm font-medium text-foreground">Nova categoria</p>
          <div className="flex items-center gap-2">
            <CategoryFields value={draft} onChange={setDraft} label="da nova categoria" />
            <Button onClick={add} disabled={createCategory.isPending} className="gap-1 shrink-0">
              <Plus className="h-4 w-4" /> Adicionar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
