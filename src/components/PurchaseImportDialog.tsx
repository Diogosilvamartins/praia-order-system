import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, FileUp, Link2, Loader2, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { useAiUsage } from "@/hooks/use-plan";
import type { Ingredient } from "@/hooks/use-ingredients";
import { convertPurchase, findIngredientMatch, parseNfeXml, STOCK_UNITS, type PurchaseItem } from "@/lib/purchase-import";
import { functionErrorBody } from "@/lib/function-error";
import { cn } from "@/lib/utils";

const NEW = "new";
const toNumber = (v: string) => Number(v.replace(",", "."));
const money = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

type Row = {
  key: number;
  /** Como veio da nota ou do cupom, para refazer a conversão ao trocar o vínculo. */
  source: PurchaseItem;
  /** Insumo vinculado ou NEW para criar. */
  link: string;
  name: string;
  unit: string;
  quantity: string;
  unitCost: string;
};

/** Valores da linha conforme o vínculo: no insumo existente, quantidade e custo vão para a unidade dele. */
function linkValues(source: PurchaseItem, ingredient: Ingredient | undefined) {
  if (!ingredient) return { unit: source.unit, quantity: String(source.quantity), unitCost: String(source.unitCost) };
  const converted = convertPurchase(source.quantity, source.unitCost, source.unit, ingredient.unit);
  return {
    unit: ingredient.unit,
    quantity: String(converted?.quantity ?? source.quantity),
    unitCost: String(converted?.unitCost ?? source.unitCost),
  };
}

/** Foto reduzida (lado maior até 1800 px, JPEG) para enviar rápido mesmo com sinal fraco. */
async function compressImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

interface Props {
  open: boolean;
  onClose: () => void;
  ingredients: Ingredient[];
}

/** Entrada de uma compra inteira no estoque, lida do XML da NF-e ou do cupom fiscal (foto ou link do QR Code). */
export function PurchaseImportDialog({ open, onClose, ingredients }: Props) {
  const { tenantId } = useTenant();
  const queryClient = useQueryClient();
  const aiUsage = useAiUsage(open);
  const xmlInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [url, setUrl] = useState("");
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    setRows(null);
    setUrl("");
    setReading(false);
    setSaving(false);
  }, [open]);

  const showPreview = (items: PurchaseItem[]) => {
    setRows(items.map((source, key) => {
      const match = findIngredientMatch(source.name, ingredients);
      return { key, source, link: match?.id ?? NEW, name: source.name, ...linkValues(source, match ?? undefined) };
    }));
  };

  const readXml = async (file: File | null | undefined) => {
    if (!file) return;
    if (!/\.xml$/i.test(file.name) || file.size > 5 * 1024 * 1024) return toast.error("Selecione o arquivo .xml da nota fiscal (até 5 MB)");
    try {
      showPreview(parseNfeXml(await file.text()));
    } catch {
      toast.error("Não encontrei produtos neste arquivo. Confira se é o XML da NF-e do fornecedor.");
    } finally {
      if (xmlInput.current) xmlInput.current.value = "";
    }
  };

  const readReceipt = async (payload: { image: string } | { url: string }) => {
    if (!tenantId || reading) return;
    setReading(true);
    try {
      const { data, error } = await supabase.functions.invoke("read-purchase-receipt", { body: { tenant_id: tenantId, ...payload } });
      if (error) {
        toast.error((await functionErrorBody(error))?.error ?? "Não foi possível ler o cupom. Tente novamente.", { duration: 9000 });
        return;
      }
      const items = ((data as { items?: { name: string; quantity: number; unit: string; unit_price: number }[] } | null)?.items ?? [])
        .map((item) => ({ name: item.name, quantity: item.quantity, unit: item.unit, unitCost: item.unit_price }));
      if (!items.length) return toast.error("Não encontrei produtos neste cupom");
      showPreview(items);
    } catch {
      toast.error("Não foi possível ler o cupom. Tente novamente.");
    } finally {
      setReading(false);
      aiUsage.refetch();
    }
  };

  const readPhoto = async (file: File | null | undefined) => {
    if (photoInput.current) photoInput.current.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Envie uma foto do cupom (JPG ou PNG)");
    let image: string;
    try {
      image = await compressImage(file);
    } catch {
      return toast.error("Não foi possível abrir esta imagem. Tente outra foto.");
    }
    await readReceipt({ image });
  };

  const update = (key: number, patch: Partial<Row>) =>
    setRows((current) => current?.map((row) => (row.key === key ? { ...row, ...patch } : row)) ?? null);

  const changeLink = (row: Row, link: string) =>
    update(row.key, { link, ...linkValues(row.source, ingredients.find((i) => i.id === link)) });

  const total = (rows ?? []).reduce((sum, row) => sum + (toNumber(row.quantity) || 0) * (toNumber(row.unitCost) || 0), 0);
  const newCount = (rows ?? []).filter((row) => row.link === NEW).length;

  const confirm = async () => {
    if (!tenantId || !rows?.length || saving) return;
    const items = [];
    for (const row of rows) {
      const quantity = toNumber(row.quantity);
      const unit_cost = toNumber(row.unitCost);
      const label = row.name.trim() || "item sem nome";
      if (row.link === NEW && !row.name.trim()) return toast.error("Dê um nome a todos os insumos novos");
      if (!(quantity > 0)) return toast.error(`Informe a quantidade de "${label}"`);
      if (!(unit_cost >= 0)) return toast.error(`Informe o custo unitário de "${label}"`);
      items.push(row.link === NEW
        ? { name: row.name.trim(), unit: row.unit, quantity, unit_cost }
        : { ingredient_id: row.link, quantity, unit_cost });
    }
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc("import_stock_purchase", { _tenant_id: tenantId, _items: items });
      if (error) throw error;
      await Promise.all(["ingredients", "product-costs", "recipe-costs"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
      const result = data as { created: number; updated: number };
      toast.success(`Entrada registrada: ${result.created} ${result.created === 1 ? "insumo novo" : "insumos novos"} e ${result.updated} ${result.updated === 1 ? "atualizado" : "atualizados"}.`);
      onClose();
    } catch {
      toast.error("Não foi possível registrar a entrada. Nada foi alterado no estoque.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importar Compra (XML / Cupom Fiscal)</DialogTitle>
          <DialogDescription>
            {rows ? "Confira os itens antes de confirmar. Nada muda no estoque até você confirmar." : "Lance uma compra inteira de uma vez: os insumos que ainda não existem são criados automaticamente."}
          </DialogDescription>
        </DialogHeader>

        {!rows ? (
          <Tabs defaultValue="xml">
            <TabsList className="grid grid-cols-2 w-full h-auto">
              <TabsTrigger value="xml" className="whitespace-normal">XML da Nota Fiscal (NF-e)</TabsTrigger>
              <TabsTrigger value="receipt" className="whitespace-normal">Cupom Fiscal (foto ou QR Code)</TabsTrigger>
            </TabsList>

            <TabsContent value="xml" className="pt-3">
              <button
                type="button"
                onClick={() => xmlInput.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); readXml(e.dataTransfer.files?.[0]); }}
                className={cn(
                  "w-full rounded-xl border-2 border-dashed p-8 text-center space-y-2 transition-colors",
                  dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50",
                )}
              >
                <FileUp className="h-8 w-8 mx-auto text-primary" />
                <p className="font-medium text-foreground">Selecione ou arraste o arquivo .xml da nota</p>
                <p className="text-xs text-muted-foreground">O fornecedor envia o XML junto com a nota. Lemos os produtos, as unidades, as quantidades e os valores.</p>
              </button>
              <input ref={xmlInput} type="file" accept=".xml,text/xml,application/xml" className="hidden" aria-label="Arquivo XML da nota fiscal" onChange={(e) => readXml(e.target.files?.[0])} />
            </TabsContent>

            <TabsContent value="receipt" className="pt-3 space-y-4">
              <div className="rounded-xl border border-border p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground"><Camera className="h-4 w-4 text-primary" /> Foto do cupom</div>
                <p className="text-xs text-muted-foreground">Fotografe o cupom inteiro, bem iluminado e sem dobras. A IA lê cada item, a quantidade ou o peso e o valor pago.</p>
                <Button onClick={() => photoInput.current?.click()} disabled={reading} className="gap-2">
                  {reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {reading ? "Lendo o cupom..." : "Tirar foto ou enviar imagem"}
                </Button>
                <input ref={photoInput} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Foto do cupom fiscal" onChange={(e) => readPhoto(e.target.files?.[0])} />
              </div>

              <div className="rounded-xl border border-border p-4 space-y-3">
                <Label htmlFor="receipt-url" className="flex items-center gap-2"><Link2 className="h-4 w-4 text-primary" /> Link do QR Code da NFC-e</Label>
                <p className="text-xs text-muted-foreground">Aponte a câmera do celular para o QR Code do cupom, copie o endereço que abrir e cole aqui.</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input id="receipt-url" value={url} maxLength={1000} placeholder="https://www.sefaz..." onChange={(e) => setUrl(e.target.value)} />
                  <Button variant="outline" onClick={() => readReceipt({ url: url.trim() })} disabled={reading || !url.trim()}>Ler link</Button>
                </div>
              </div>

              {aiUsage.left !== null && (
                <p className="text-xs text-muted-foreground">Cada leitura de cupom conta como 1 uso de IA do mês. Restam {aiUsage.left} de {aiUsage.limit}.</p>
              )}
            </TabsContent>
          </Tabs>
        ) : (
          <div className="space-y-3">
            <div className="hidden md:grid grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_90px_90px_110px_32px] gap-2 px-3 text-xs font-medium text-muted-foreground">
              <span>Item lido</span><span>Insumo no estoque</span><span>Quantidade</span><span>Unidade</span><span>Custo unit. (R$)</span><span />
            </div>
            <ul className="space-y-2">
              {rows.map((row) => {
                const isNew = row.link === NEW;
                return (
                  <li key={row.key} data-testid="purchase-row" className="rounded-lg border border-border p-3 grid gap-2 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_90px_90px_110px_32px] md:items-start">
                    <div className="space-y-1.5 min-w-0">
                      {isNew ? (
                        <Input aria-label="Nome do novo insumo" value={row.name} maxLength={120} onChange={(e) => update(row.key, { name: e.target.value })} />
                      ) : (
                        <p className="text-sm text-foreground break-words pt-2">{row.source.name}</p>
                      )}
                      <Badge variant="outline" className={cn(isNew ? "border-primary text-primary" : "border-green-600 text-green-700 dark:text-green-400")}>
                        {isNew ? "Novo Insumo (Será criado)" : "Atualizar Estoque e Custo"}
                      </Badge>
                    </div>
                    <Select value={row.link} onValueChange={(link) => changeLink(row, link)}>
                      <SelectTrigger aria-label="Insumo no estoque"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NEW}>Criar novo insumo</SelectItem>
                        {ingredients.map((ingredient) => (
                          <SelectItem key={ingredient.id} value={ingredient.id}>{ingredient.name} ({ingredient.unit})</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input aria-label="Quantidade" inputMode="decimal" value={row.quantity} onChange={(e) => update(row.key, { quantity: e.target.value })} />
                    {isNew ? (
                      <Select value={row.unit} onValueChange={(unit) => update(row.key, { unit })}>
                        <SelectTrigger aria-label="Unidade"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {STOCK_UNITS.map((unit) => <SelectItem key={unit} value={unit}>{unit}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    ) : (
                      <p className="text-sm text-muted-foreground md:pt-2">{row.unit}</p>
                    )}
                    <Input aria-label="Custo unitário" inputMode="decimal" value={row.unitCost} onChange={(e) => update(row.key, { unitCost: e.target.value })} />
                    <Button variant="ghost" size="icon" className="h-8 w-8 justify-self-end" aria-label={`Tirar ${row.source.name} da entrada`}
                      onClick={() => setRows((current) => current?.filter((r) => r.key !== row.key) ?? null)}>
                      <X className="h-4 w-4" />
                    </Button>
                  </li>
                );
              })}
            </ul>
            {rows.length === 0 && <p className="text-sm text-muted-foreground text-center py-4">Nenhum item para lançar.</p>}
            <p className="text-sm text-muted-foreground">
              {rows.length} {rows.length === 1 ? "item" : "itens"}, {newCount} {newCount === 1 ? "insumo novo" : "insumos novos"} · Total da compra: <strong className="text-foreground">{money(total)}</strong>
            </p>
          </div>
        )}

        {rows && (
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setRows(null)} disabled={saving}>Voltar</Button>
            <Button onClick={confirm} disabled={saving || rows.length === 0} className="gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Confirmar Entrada no Estoque
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
