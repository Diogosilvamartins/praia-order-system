import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Copy, ImagePlus, Loader2, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";

const DAYS = [
  ["mon", "Segunda"], ["tue", "Terça"], ["wed", "Quarta"], ["thu", "Quinta"],
  ["fri", "Sexta"], ["sat", "Sábado"], ["sun", "Domingo"],
] as const;

type DayHours = { closed: boolean; open: string; close: string };
type Hours = Record<string, DayHours>;
// Sem horários salvos o estabelecimento não tem restrição: o formulário começa com o dia inteiro
const DEFAULT_DAY: DayHours = { closed: false, open: "00:00", close: "23:59" };

type Form = {
  name: string;
  phone: string;
  logo_url: string;
  banner_url: string;
  primary_color: string;
  description: string;
  legal_name: string;
  document: string;
  zip_code: string;
  address: string;
  address_reference: string;
  is_open: boolean;
  opening_hours: Hours;
  prep_time_minutes: string;
  min_order_amount: string;
  service_fee_percent: string;
  pix_key: string;
};

const toNumber = (v: string) => Number(v.replace(",", "."));

/** CPF (11 dígitos) ou CNPJ (14 dígitos), com a pontuação de cada um. */
function formatDocument(value: string) {
  const d = value.replace(/\D/g, "").slice(0, 14);
  if (d.length <= 11) {
    return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1-$2");
  }
  return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
}

const formatZip = (value: string) => value.replace(/\D/g, "").slice(0, 8).replace(/^(\d{5})(\d)/, "$1-$2");

function ImageField({
  label, hint, value, onChange, tenantId, kind,
}: { label: string; hint: string; value: string; onChange: (url: string) => void; tenantId: string; kind: "logo" | "banner" }) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const upload = async (file: File) => {
    if (!file.type.startsWith("image/")) return toast.error("Escolha um arquivo de imagem");
    if (file.size > 5 * 1024 * 1024) return toast.error("A imagem deve ter no máximo 5 MB");
    setUploading(true);
    try {
      const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `${tenantId}/${kind}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("menu-images").upload(path, file, { contentType: file.type });
      if (error) throw error;
      onChange(supabase.storage.from("menu-images").getPublicUrl(path).data.publicUrl);
    } catch {
      toast.error("Não foi possível enviar a imagem");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex items-center gap-3">
        <div className={`${kind === "logo" ? "h-16 w-16" : "h-16 w-32"} shrink-0 rounded-lg border border-border bg-secondary overflow-hidden flex items-center justify-center`}>
          {value ? <img src={value} alt={label} className="h-full w-full object-cover" /> : <ImagePlus className="h-5 w-5 text-muted-foreground" />}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) upload(file);
            e.target.value = "";
          }}
        />
        <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => input.current?.click()} className="gap-2">
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
          {value ? `Trocar ${label.toLowerCase()}` : `Enviar ${label.toLowerCase()}`}
        </Button>
        {value && (
          <Button type="button" variant="ghost" size="icon" aria-label={`Remover ${label.toLowerCase()}`} onClick={() => onChange("")}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

/** Dados de cada estabelecimento, em abas. Dono e gerente alteram. */
export function EstablishmentSettings() {
  const { tenantId, activeTenant, refetch: refetchTenants } = useTenant();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);

  const { data: tenant } = useQuery({
    queryKey: ["tenant-settings", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tenants")
        .select("name, phone, slug, logo_url, banner_url, primary_color, description, legal_name, document, zip_code, address, address_reference, is_open, opening_hours, prep_time_minutes, min_order_amount, service_fee_percent, pix_key")
        .eq("id", tenantId!)
        .single();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!tenant) return setForm(null);
    const saved = (tenant.opening_hours ?? {}) as Hours;
    setForm({
      name: tenant.name,
      phone: tenant.phone ?? "",
      logo_url: tenant.logo_url ?? "",
      banner_url: tenant.banner_url ?? "",
      primary_color: tenant.primary_color ?? "",
      description: tenant.description ?? "",
      legal_name: tenant.legal_name ?? "",
      document: formatDocument(tenant.document ?? ""),
      zip_code: formatZip(tenant.zip_code ?? ""),
      address: tenant.address ?? "",
      address_reference: tenant.address_reference ?? "",
      is_open: tenant.is_open,
      opening_hours: Object.fromEntries(DAYS.map(([key]) => [key, { ...DEFAULT_DAY, ...saved[key] }])),
      prep_time_minutes: tenant.prep_time_minutes == null ? "" : String(tenant.prep_time_minutes),
      min_order_amount: Number(tenant.min_order_amount).toFixed(2).replace(".", ","),
      service_fee_percent: String(Number(tenant.service_fee_percent)).replace(".", ","),
      pix_key: tenant.pix_key ?? "",
    });
  }, [tenant]);

  if (!tenantId || !form) return null;

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => (f ? { ...f, [key]: value } : f));
  const setDay = (day: string, patch: Partial<DayHours>) =>
    set("opening_hours", { ...form.opening_hours, [day]: { ...form.opening_hours[day], ...patch } });

  const save = async (data: Record<string, unknown>) => {
    setSaving(true);
    try {
      const { error } = await supabase.rpc("update_tenant_settings", { _tenant_id: tenantId, _data: data as never });
      if (error) throw error;
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["tenant-settings", tenantId] }), refetchTenants()]);
      toast.success("Dados salvos!");
    } catch (error) {
      const message = (error as { message?: string })?.message ?? "";
      toast.error(message.includes("not_allowed") ? "Só o dono ou o gerente pode alterar estes dados" : "Não foi possível salvar. Confira os valores informados");
    } finally {
      setSaving(false);
    }
  };

  const saveIdentity = () => {
    if (!form.name.trim()) return toast.error("Informe o nome do estabelecimento");
    if (form.primary_color && !/^#[0-9a-fA-F]{6}$/.test(form.primary_color)) return toast.error("Cor inválida. Use o formato #RRGGBB");
    save({ name: form.name, logo_url: form.logo_url, banner_url: form.banner_url, primary_color: form.primary_color, description: form.description });
  };

  const saveContact = () => {
    const digits = form.document.replace(/\D/g, "");
    if (digits && digits.length !== 11 && digits.length !== 14) return toast.error("Informe um CPF (11 dígitos) ou CNPJ (14 dígitos)");
    const phone = form.phone.replace(/\D/g, "");
    if (phone && (phone.length < 10 || phone.length > 15)) return toast.error("WhatsApp inválido. Use código do país + DDD + número");
    const zip = form.zip_code.replace(/\D/g, "");
    if (zip && zip.length !== 8) return toast.error("O CEP tem 8 dígitos");
    save({ legal_name: form.legal_name, document: digits, phone, zip_code: form.zip_code, address: form.address, address_reference: form.address_reference });
  };

  const saveOperation = () => {
    const prep = form.prep_time_minutes.trim() === "" ? null : Number(form.prep_time_minutes);
    const min = toNumber(form.min_order_amount || "0");
    const fee = toNumber(form.service_fee_percent || "0");
    if (prep !== null && (!Number.isInteger(prep) || prep < 0 || prep > 600)) return toast.error("Tempo de preparo: de 0 a 600 minutos");
    if (!Number.isFinite(min) || min < 0) return toast.error("Pedido mínimo inválido");
    if (!Number.isFinite(fee) || fee < 0 || fee > 100) return toast.error("Taxa de serviço: de 0 a 100%");
    if (DAYS.some(([key]) => !form.opening_hours[key].closed && form.opening_hours[key].open === form.opening_hours[key].close)) {
      return toast.error("Abertura e fechamento não podem ser no mesmo horário");
    }
    save({ is_open: form.is_open, opening_hours: form.opening_hours, prep_time_minutes: prep, min_order_amount: min, service_fee_percent: fee });
  };

  const publicLink = `${window.location.origin}/menu/${tenant?.slug ?? ""}`;
  const SaveButton = ({ onClick }: { onClick: () => void }) => (
    <Button onClick={onClick} disabled={saving} className="gap-2">
      <Save className="h-4 w-4" /> Salvar
    </Button>
  );

  return (
    <div className="glass rounded-xl p-6 max-w-2xl space-y-5">
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-lg bg-primary/10"><Building2 className="h-5 w-5 text-primary" /></div>
        <div>
          <h2 className="font-semibold text-foreground">Perfil do Estabelecimento</h2>
          <p className="text-sm text-muted-foreground">Dados de {activeTenant?.name ?? "este estabelecimento"}; cada estabelecimento tem os seus</p>
        </div>
      </div>

      <Tabs defaultValue="identity">
        <TabsList className="grid grid-cols-2 sm:grid-cols-4 h-auto">
          <TabsTrigger value="identity">Identidade</TabsTrigger>
          <TabsTrigger value="contact">Fiscal e endereço</TabsTrigger>
          <TabsTrigger value="operation">Operação</TabsTrigger>
          <TabsTrigger value="payments">Pagamentos</TabsTrigger>
        </TabsList>

        <TabsContent value="identity" className="space-y-4 pt-2">
          <div className="space-y-2">
            <Label htmlFor="tenant-name">Nome do estabelecimento</Label>
            <Input id="tenant-name" value={form.name} maxLength={120} placeholder="Ex.: Monster Burger" onChange={(e) => set("name", e.target.value)} />
            <p className="text-xs text-muted-foreground">Usado no cardápio e no cupom do caixa.</p>
          </div>
          <ImageField label="Logo" hint="Imagem quadrada, até 5 MB." value={form.logo_url} onChange={(v) => set("logo_url", v)} tenantId={tenantId} kind="logo" />
          <ImageField label="Banner" hint="Imagem larga para o topo do cardápio, até 5 MB." value={form.banner_url} onChange={(v) => set("banner_url", v)} tenantId={tenantId} kind="banner" />
          <div className="space-y-2">
            <Label htmlFor="tenant-color">Cor primária</Label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Escolher cor primária"
                value={/^#[0-9a-fA-F]{6}$/.test(form.primary_color) ? form.primary_color : "#000000"}
                onChange={(e) => set("primary_color", e.target.value)}
                className="h-10 w-12 rounded-md border border-border bg-background p-1"
              />
              <Input id="tenant-color" value={form.primary_color} maxLength={7} placeholder="#FF6B00" onChange={(e) => set("primary_color", e.target.value.trim())} className="w-32 font-mono" />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="tenant-description">Descrição</Label>
            <Textarea id="tenant-description" value={form.description} maxLength={500} rows={3} placeholder="Conte em poucas palavras o que o cliente encontra aqui" onChange={(e) => set("description", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tenant-link">Link público do cardápio</Label>
            <div className="flex gap-2">
              <Input id="tenant-link" readOnly value={publicLink} className="font-mono text-xs" />
              <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label="Copiar link público" onClick={() => { navigator.clipboard.writeText(publicLink); toast.success("Link copiado!"); }}>
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <SaveButton onClick={saveIdentity} />
        </TabsContent>

        <TabsContent value="contact" className="space-y-4 pt-2">
          <div className="space-y-2">
            <Label htmlFor="tenant-legal-name">Razão Social</Label>
            <Input id="tenant-legal-name" value={form.legal_name} maxLength={120} onChange={(e) => set("legal_name", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tenant-document">CNPJ ou CPF</Label>
            <Input id="tenant-document" value={form.document} inputMode="numeric" placeholder="00.000.000/0000-00" onChange={(e) => set("document", formatDocument(e.target.value))} className="font-mono" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tenant-phone">WhatsApp para pedidos</Label>
            <Input id="tenant-phone" value={form.phone} inputMode="numeric" maxLength={15} placeholder="5533999999999" onChange={(e) => set("phone", e.target.value.replace(/\D/g, ""))} className="font-mono" />
            <p className="text-xs text-muted-foreground">Código do país + DDD + número. Usado no envio de pedidos pelo cardápio.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="tenant-zip">CEP</Label>
            <Input id="tenant-zip" value={form.zip_code} inputMode="numeric" placeholder="00000-000" onChange={(e) => set("zip_code", formatZip(e.target.value))} className="w-40 font-mono" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tenant-address">Endereço</Label>
            <Input id="tenant-address" value={form.address} maxLength={200} placeholder="Rua, número, bairro, cidade" onChange={(e) => set("address", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tenant-reference">Ponto de referência</Label>
            <Input id="tenant-reference" value={form.address_reference} maxLength={200} placeholder="Ex.: em frente ao posto 3" onChange={(e) => set("address_reference", e.target.value)} />
          </div>
          <SaveButton onClick={saveContact} />
        </TabsContent>

        <TabsContent value="operation" className="space-y-4 pt-2">
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
            <div>
              <Label htmlFor="tenant-open">Estabelecimento aberto</Label>
              <p className="text-xs text-muted-foreground">Chave manual: desligada, o cardápio mostra "Estabelecimento Fechado" e o cliente não consegue pedir.</p>
            </div>
            <Switch id="tenant-open" checked={form.is_open} onCheckedChange={(v) => set("is_open", v)} />
          </div>
          <div className="space-y-2">
            <Label>Horários de funcionamento</Label>
            <p className="text-xs text-muted-foreground">Fora destes horários o cliente não consegue pedir. Fechamento menor que a abertura vale até a madrugada do dia seguinte.</p>
            <div className="space-y-2">
              {DAYS.map(([key, label]) => {
                const day = form.opening_hours[key];
                return (
                  <div key={key} className="flex flex-wrap items-center gap-2">
                    <Switch aria-label={`Abre ${label}`} checked={!day.closed} onCheckedChange={(v) => setDay(key, { closed: !v })} />
                    <span className="w-20 text-sm text-foreground">{label}</span>
                    {day.closed ? (
                      <span className="text-sm text-muted-foreground">Fechado</span>
                    ) : (
                      <>
                        <Input type="time" aria-label={`Abertura ${label}`} value={day.open} onChange={(e) => setDay(key, { open: e.target.value })} className="w-28" />
                        <span className="text-sm text-muted-foreground">às</span>
                        <Input type="time" aria-label={`Fechamento ${label}`} value={day.close} onChange={(e) => setDay(key, { close: e.target.value })} className="w-28" />
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="tenant-prep">Tempo de preparo (min)</Label>
              <Input id="tenant-prep" value={form.prep_time_minutes} inputMode="numeric" placeholder="30" onChange={(e) => set("prep_time_minutes", e.target.value.replace(/\D/g, "").slice(0, 3))} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tenant-min-order">Pedido mínimo (R$)</Label>
              <Input id="tenant-min-order" value={form.min_order_amount} inputMode="decimal" placeholder="0,00" onChange={(e) => set("min_order_amount", e.target.value.replace(/[^\d.,]/g, ""))} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tenant-fee">Taxa de serviço (%)</Label>
              <Input id="tenant-fee" value={form.service_fee_percent} inputMode="decimal" placeholder="10" onChange={(e) => set("service_fee_percent", e.target.value.replace(/[^\d.,]/g, ""))} />
            </div>
          </div>
          <SaveButton onClick={saveOperation} />
        </TabsContent>

        <TabsContent value="payments" className="space-y-4 pt-2">
          <div className="space-y-2">
            <Label htmlFor="tenant-pix-key">Chave Pix</Label>
            <Input id="tenant-pix-key" value={form.pix_key} maxLength={120} placeholder="CNPJ, celular, e-mail ou chave aleatória" onChange={(e) => set("pix_key", e.target.value)} />
            <p className="text-xs text-muted-foreground">Chave do estabelecimento para receber Pix direto. A cobrança automática por Pix usa a conta InfinitePay.</p>
          </div>
          <SaveButton onClick={() => save({ pix_key: form.pix_key })} />
          <div className="border-t border-border pt-4 space-y-2">
            <p className="text-sm text-foreground">Formas aceitas (Pix, cartão e dinheiro) e as contas que recebem</p>
            <Button asChild variant="outline">
              <Link to="/settings/payments">Abrir Meios de Pagamento</Link>
            </Button>
            <p className="text-xs text-muted-foreground">Só o dono do estabelecimento acessa essa tela.</p>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
