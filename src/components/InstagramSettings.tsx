import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, Copy, Instagram, Loader2, Pencil, Plus, Send, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { saveTenantSecretRow } from "@/lib/tenant-secrets";
import { ImageField } from "@/components/TenantImageField";
import { useMenuItems } from "@/hooks/use-menu-items";
import { formatEventDate, useEvents, type EstablishmentEvent } from "@/hooks/use-events";

type Props = { tenantId: string; tenantName: string; slug: string };
type Mode = "muse" | "direct";

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
const copy = (text: string, message: string) => {
  navigator.clipboard.writeText(text);
  toast.success(message);
};
const errorMessage = async (error: unknown, fallback: string) => {
  // A função devolve o motivo em JSON mesmo quando recusa
  const body = await (error as { context?: Response })?.context?.json?.().catch(() => null);
  return typeof body?.error === "string" ? body.error : fallback;
};
const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const EMPTY_EVENT = { title: "", description: "", event_date: "", image_url: "", is_active: true };

function EventsSection({ tenantId }: { tenantId: string }) {
  const { events, isLoading, saveEvent, deleteEvent } = useEvents(tenantId);
  const [editing, setEditing] = useState<(typeof EMPTY_EVENT & { id?: string }) | null>(null);

  const open = (event?: EstablishmentEvent) =>
    setEditing(event
      ? { id: event.id, title: event.title, description: event.description, event_date: toLocalInput(event.event_date), image_url: event.image_url ?? "", is_active: event.is_active }
      : { ...EMPTY_EVENT });

  const submit = async () => {
    if (!editing) return;
    if (!editing.title.trim()) return toast.error("Informe o título");
    try {
      await saveEvent.mutateAsync({
        id: editing.id,
        title: editing.title.trim(),
        description: editing.description.trim(),
        event_date: editing.event_date ? new Date(editing.event_date).toISOString() : null,
        image_url: editing.image_url || null,
        is_active: editing.is_active,
      });
      toast.success("Evento salvo!");
      setEditing(null);
    } catch {
      toast.error("Não foi possível salvar. Só o dono ou o gerente pode alterar eventos");
    }
  };

  const remove = async (event: EstablishmentEvent) => {
    if (!window.confirm(`Apagar "${event.title}"?`)) return;
    try {
      await deleteEvent.mutateAsync(event.id);
      toast.success("Evento apagado");
    } catch {
      toast.error("Não foi possível apagar o evento");
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-foreground">Eventos e promoções</h3>
          <p className="text-xs text-muted-foreground">Os ativos aparecem no topo do cardápio público até o dia do evento.</p>
        </div>
        <Button type="button" size="sm" variant="outline" className="gap-2 shrink-0" onClick={() => open()}>
          <Plus className="h-4 w-4" /> Novo evento
        </Button>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando...</p>
      ) : events.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">Nenhum evento ou promoção cadastrado.</p>
      ) : (
        <ul className="space-y-2">
          {events.map((event) => (
            <li key={event.id} className={`flex items-center gap-3 rounded-lg border border-border p-3 ${event.is_active ? "" : "opacity-60"}`}>
              {event.image_url
                ? <img src={event.image_url} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover" />
                : <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-secondary"><CalendarDays className="h-5 w-5 text-muted-foreground" /></div>}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">{event.title}</p>
                <p className="text-xs text-muted-foreground">
                  {event.event_date ? formatEventDate(event.event_date) : "Sem data"}{event.is_active ? "" : " · desativado"}
                </p>
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label={`Editar ${event.title}`} onClick={() => open(event)}><Pencil className="h-4 w-4" /></Button>
              <Button type="button" variant="ghost" size="icon" aria-label={`Apagar ${event.title}`} onClick={() => remove(event)}><Trash2 className="h-4 w-4" /></Button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Editar evento" : "Novo evento ou promoção"}</DialogTitle>
            <DialogDescription>Aparece no cardápio público enquanto estiver ativo.</DialogDescription>
          </DialogHeader>
          {editing && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="event-title">Título</Label>
                <Input id="event-title" value={editing.title} maxLength={120} placeholder="Ex.: Pagode de domingo" onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="event-description">Descrição</Label>
                <Textarea id="event-description" value={editing.description} maxLength={500} rows={3} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="event-date">Data e hora (opcional)</Label>
                <Input id="event-date" type="datetime-local" value={editing.event_date} onChange={(e) => setEditing({ ...editing, event_date: e.target.value })} className="w-60" />
                <p className="text-xs text-muted-foreground">Sem data, fica no cardápio até você desativar.</p>
              </div>
              <ImageField label="Imagem" hint="Até 5 MB. Para publicar no Instagram, use JPEG." value={editing.image_url} onChange={(v) => setEditing((e) => (e ? { ...e, image_url: v } : e))} tenantId={tenantId} kind="evento" />
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <Label htmlFor="event-active">Ativo</Label>
                <Switch id="event-active" checked={editing.is_active} onCheckedChange={(v) => setEditing({ ...editing, is_active: v })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button type="button" onClick={submit} disabled={saveEvent.isPending}>Salvar evento</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function CopyBlock({ label, text }: { label: string; text: string }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label>{label}</Label>
        <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => copy(text, "Prompt copiado!")}>
          <Copy className="h-4 w-4" /> Copiar prompt
        </Button>
      </div>
      <p className="whitespace-pre-line rounded-lg border border-border bg-secondary/50 p-3 text-sm text-foreground">{text}</p>
    </div>
  );
}

function MuseOption({ tenantName, slug }: { tenantName: string; slug: string }) {
  const feedUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/muse-catalog-feed?slug=${slug}`;
  const menuPrompt = `Todos os dias às 11h, abra este link: ${feedUrl}\nEle traz o cardápio atualizado de ${tenantName}. Escolha um produto com foto que você ainda não divulgou nesta semana, escreva uma legenda curta e apetitosa em português, com o preço que está no link e até 5 hashtags, e publique no meu Instagram usando a foto do produto. Não invente preços nem promoções. Nas primeiras vezes, me mostre o post antes de publicar.`;
  const eventsPrompt = `Todos os dias às 9h, abra este link: ${feedUrl}\nVeja a lista "events" de ${tenantName}. Se houver evento ou promoção hoje ou amanhã, crie um post para o meu Instagram com a imagem do evento, o título, a data e um convite animado em português. Se não houver, não publique nada. Use só os dados do link e me avise quando publicar.`;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="feed-url">Link de dados do estabelecimento</Label>
        <div className="flex gap-2">
          <Input id="feed-url" readOnly value={feedUrl} className="font-mono text-xs" />
          <Button type="button" variant="outline" className="shrink-0 gap-2" onClick={() => copy(feedUrl, "Link copiado!")}>
            <Copy className="h-4 w-4" /> Copiar Link
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Traz só o que já é público no cardápio: dados da loja, horários, produtos disponíveis com fotos e eventos ativos.</p>
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-foreground">
        <li>Abra o Meta Muse (app ou muse.ai) com a mesma conta do Instagram do estabelecimento.</li>
        <li>Confira em Configurações → Conectores se o Instagram está conectado.</li>
        <li>Copie um dos prompts abaixo e cole na conversa com o Muse.</li>
        <li>Aprove o primeiro post para conferir o resultado. Ajuste o horário no próprio prompt, se quiser.</li>
      </ol>
      <CopyBlock label="Prompt 1: post diário do cardápio" text={menuPrompt} />
      <CopyBlock label="Prompt 2: divulgação de eventos e promoções" text={eventsPrompt} />
    </div>
  );
}

type Integration = { instagram_business_account_id: string | null; has_access_token: boolean | null; auto_post_enabled: boolean; preferred_post_time: string };

function DirectOption({ tenantId, saved, onSaved }: { tenantId: string; saved: Integration | null; onSaved: () => Promise<unknown> }) {
  const { menuItems } = useMenuItems();
  const { events } = useEvents(tenantId);
  const [accountId, setAccountId] = useState("");
  const [token, setToken] = useState("");
  const [autoPost, setAutoPost] = useState(false);
  const [postTime, setPostTime] = useState("18:00");
  const [saving, setSaving] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [selected, setSelected] = useState("");
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState<"caption" | "publish" | null>(null);

  useEffect(() => {
    setAccountId(saved?.instagram_business_account_id ?? "");
    setAutoPost(saved?.auto_post_enabled ?? false);
    setPostTime((saved?.preferred_post_time ?? "18:00").slice(0, 5));
    setToken("");
  }, [saved]);

  const connected = !!saved?.instagram_business_account_id && !!saved?.has_access_token;
  const products = menuItems.filter((mi) => mi.available && mi.category_active && mi.image);
  const eventOptions = events.filter((e) => e.is_active && e.image_url);

  const upsert = async (values: Record<string, unknown>, message: string) => {
    setSaving(true);
    try {
      await saveTenantSecretRow("instagram_integrations", tenantId, values);
      await onSaved();
      toast.success(message);
    } catch {
      toast.error("Não foi possível salvar. Só o dono ou o gerente pode alterar a integração");
    } finally {
      setSaving(false);
    }
  };

  const saveConnection = () => {
    const id = accountId.trim();
    if (!/^\d{5,30}$/.test(id)) return toast.error("O Instagram Business ID tem só números");
    if (!token.trim() && !saved?.has_access_token) return toast.error("Informe o Token de Acesso");
    // Campo vazio mantém o token já salvo
    upsert({ instagram_business_account_id: id, ...(token.trim() ? { access_token: token.trim() } : {}) }, "Conta do Instagram salva!");
  };

  const disconnect = async () => {
    if (!window.confirm("Desconectar o Instagram deste estabelecimento? O token salvo será apagado.")) return;
    setSaving(true);
    const { error } = await supabase.from("instagram_integrations").delete().eq("tenant_id", tenantId);
    setSaving(false);
    if (error) return toast.error("Não foi possível desconectar");
    await onSaved();
    toast.success("Instagram desconectado");
  };

  const call = async (action: "caption" | "publish") => {
    const [kind, item_id] = selected.split(":");
    if (!item_id) return toast.error("Escolha um produto ou evento");
    setBusy(action);
    try {
      const { data, error } = await supabase.functions.invoke("instagram-direct-post", {
        body: { action, tenant_id: tenantId, kind, item_id, ...(action === "publish" && caption.trim() ? { caption: caption.trim() } : {}) },
      });
      if (error) throw error;
      if (action === "caption") {
        setCaption(data.caption);
      } else {
        toast.success("Publicado no Instagram!");
        setPublishOpen(false);
      }
    } catch (error) {
      toast.error(await errorMessage(error, action === "caption" ? "Não foi possível gerar a legenda. Tente novamente." : "Não foi possível publicar. Tente novamente."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-4">
        <p className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
          {connected ? <><Check className="h-4 w-4 text-primary" /> Conta conectada</> : "Conta ainda não conectada"}
        </p>
        <div className="space-y-2">
          <Label htmlFor="ig-account">Instagram Business ID</Label>
          <Input id="ig-account" value={accountId} inputMode="numeric" placeholder="17841400000000000" onChange={(e) => setAccountId(e.target.value.replace(/\D/g, "").slice(0, 30))} className="font-mono" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ig-token">Token de Acesso</Label>
          <Input id="ig-token" type="password" autoComplete="off" value={token} maxLength={1000} placeholder={saved?.has_access_token ? "•••••••• (salvo; preencha só para trocar)" : "Cole o token gerado no painel da Meta"} onChange={(e) => setToken(e.target.value)} className="font-mono" />
          <p className="text-xs text-muted-foreground">Precisa da permissão de publicar conteúdo. Depois de salvo, o token não aparece mais na tela.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={saveConnection} disabled={saving}>Salvar conexão</Button>
          <Button type="button" variant="outline" disabled className="gap-2">
            <Instagram className="h-4 w-4" /> Conectar com Instagram
          </Button>
          {saved && <Button type="button" variant="ghost" onClick={disconnect} disabled={saving}>Desconectar</Button>}
        </div>
        <p className="text-xs text-muted-foreground">O login direto pelo Instagram ainda não está disponível; por enquanto, use o ID e o token.</p>
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <Label htmlFor="ig-auto">Postagem automática diária</Label>
            <p className="text-xs text-muted-foreground">Uma publicação por dia: um evento dos próximos 2 dias ou um produto com foto sorteado, com legenda feita por IA.</p>
          </div>
          <Switch id="ig-auto" checked={autoPost} disabled={!connected} onCheckedChange={setAutoPost} />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-2">
            <Label htmlFor="ig-time">Horário da postagem</Label>
            <Select value={postTime} onValueChange={setPostTime} disabled={!connected}>
              <SelectTrigger id="ig-time" className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>{HOURS.map((h) => <SelectItem key={h} value={h}>{h}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Button type="button" variant="outline" disabled={!connected || saving} onClick={() => upsert({ auto_post_enabled: autoPost, preferred_post_time: postTime }, "Postagem automática salva!")}>
            Salvar postagem automática
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Horário de Brasília.</p>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        <Button type="button" className="gap-2" disabled={!connected} onClick={() => { setSelected(""); setCaption(""); setPublishOpen(true); }}>
          <Send className="h-4 w-4" /> Publicar Destaque Agora
        </Button>
        {!connected && <p className="text-xs text-muted-foreground">Salve a conexão para publicar.</p>}
      </div>

      <Dialog open={publishOpen} onOpenChange={(o) => !busy && setPublishOpen(o)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Publicar destaque no Instagram</DialogTitle>
            <DialogDescription>Escolha um produto ou evento com imagem, gere a legenda e publique.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="ig-item">Produto ou evento</Label>
              <Select value={selected} onValueChange={(v) => { setSelected(v); setCaption(""); }}>
                <SelectTrigger id="ig-item"><SelectValue placeholder="Escolha o destaque" /></SelectTrigger>
                <SelectContent>
                  {eventOptions.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>Eventos e promoções</SelectLabel>
                      {eventOptions.map((e) => <SelectItem key={e.id} value={`event:${e.id}`}>{e.title}</SelectItem>)}
                    </SelectGroup>
                  )}
                  {products.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>Produtos</SelectLabel>
                      {products.map((p) => <SelectItem key={p.id} value={`product:${p.id}`}>{p.name}</SelectItem>)}
                    </SelectGroup>
                  )}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Só aparecem itens ativos com imagem, porque o Instagram exige uma foto.</p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ig-caption">Legenda</Label>
                <Button type="button" variant="ghost" size="sm" className="gap-2" disabled={!selected || !!busy} onClick={() => call("caption")}>
                  {busy === "caption" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {busy === "caption" ? "Gerando legenda..." : "Gerar legenda com IA"}
                </Button>
              </div>
              <Textarea id="ig-caption" value={caption} rows={7} maxLength={2200} disabled={busy === "caption"} placeholder="Gere a legenda com IA ou escreva a sua" onChange={(e) => setCaption(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={!!busy} onClick={() => setPublishOpen(false)}>Cancelar</Button>
            <Button type="button" className="gap-2" disabled={!selected || !caption.trim() || !!busy} onClick={() => call("publish")}>
              {busy === "publish" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {busy === "publish" ? "Publicando..." : "Publicar no Instagram"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Aba "Instagram e Divulgação": eventos do estabelecimento e as duas formas de divulgar. */
export function InstagramSettings({ tenantId, tenantName, slug }: Props) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode | null>(null);

  const { data: saved = null } = useQuery({
    queryKey: ["instagram-integration", tenantId],
    queryFn: async () => {
      // O token não volta do banco: só a informação de que está salvo.
      const { data, error } = await supabase
        .from("instagram_integrations")
        .select("instagram_business_account_id, has_access_token, auto_post_enabled, preferred_post_time")
        .eq("tenant_id", tenantId)
        .maybeSingle();
      if (error) throw error;
      return data as Integration | null;
    },
  });

  const active: Mode = mode ?? (saved?.has_access_token ? "direct" : "muse");
  const options: { id: Mode; title: string; badge?: string; text: string }[] = [
    { id: "muse", title: "Automação pelo Meta Muse", badge: "Recomendado", text: "Sem configuração técnica: o Muse lê o seu cardápio por um link e cria os posts." },
    { id: "direct", title: "Publicação direta no Instagram", text: "Pela API oficial da Meta, com a conta Instagram Business do estabelecimento." },
  ];

  return (
    <>
      <EventsSection tenantId={tenantId} />
      <section className="space-y-4 border-t border-border pt-5">
        <div>
          <h3 className="font-semibold text-foreground">Divulgação no Instagram</h3>
          <p className="text-xs text-muted-foreground">Escolha como este estabelecimento quer divulgar.</p>
        </div>
        <div role="radiogroup" aria-label="Forma de divulgação" className="grid gap-3 sm:grid-cols-2">
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active === option.id}
              onClick={() => setMode(option.id)}
              className={`rounded-xl border p-4 text-left transition ${active === option.id ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:border-primary/50"}`}
            >
              <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                {option.title}
                {option.badge && <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">{option.badge}</span>}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">{option.text}</span>
            </button>
          ))}
        </div>
        {active === "muse"
          ? <MuseOption tenantName={tenantName} slug={slug} />
          : <DirectOption tenantId={tenantId} saved={saved} onSaved={() => queryClient.invalidateQueries({ queryKey: ["instagram-integration", tenantId] })} />}
      </section>
    </>
  );
}
