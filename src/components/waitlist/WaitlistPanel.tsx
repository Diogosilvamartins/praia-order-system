import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { publicOrigin } from "@/lib/public-url";
import { waitlistStatusLabels } from "@/lib/waitlist";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Users, Plus, QrCode } from "lucide-react";
import { toast } from "sonner";
import WaitlistForm from "./WaitlistForm";
export default function WaitlistPanel() {
  const { tenantId, activeTenant, tenantRole } = useTenant();
  const [params, setParams] = useSearchParams();
  const page = Math.max(0, Number(params.get("esperaPagina")) || 0);
  const history = params.get("esperaHistorico") === "sim";
  const [add, setAdd] = useState(false);
  const [qr, setQr] = useState(false);
  const client = useQueryClient();
  const allowed = ["owner", "manager", "waiter", "cashier"].includes(tenantRole ?? "");
  const list = useQuery({ queryKey: ["waitlist", tenantId, page, history], enabled: !!tenantId && allowed, refetchInterval: 15000,
    queryFn: async () => {
      let q = supabase.from("waitlist_entries").select("id,name,phone,party_size,status,created_at,notified_table_name", { count: "exact" }).eq("tenant_id", tenantId!);
      if (!history) q = q.in("status", ["waiting", "called"]);
      const { data, error, count } = await q.order("created_at", { ascending: !history }).order("id").range(page * 20, page * 20 + 19);
      if (error) throw error;
      return { rows: data, count: count ?? 0 };
    } });
  const status = useMutation({ mutationFn: async ({ id, value }: { id: string; value: string }) => {
    const { error } = await supabase.rpc("set_waitlist_status", { _tenant_id: tenantId!, _entry_id: id, _status: value });
    if (error) throw error;
  }, onSuccess: () => { client.invalidateQueries({ queryKey: ["waitlist", tenantId] }); }, onError: () => toast.error("Não foi possível atualizar a lista.") });
  const changePage = (next: number) => setParams(prev => { prev.set("esperaPagina", String(next)); return prev; });
  if (!allowed || !tenantId) return null;
  const path = `/espera/${activeTenant?.slug}`;
  return <section aria-label="Lista de espera" className="rounded-xl border border-border bg-card p-5 space-y-4">
    <div className="flex justify-between items-center gap-3 flex-wrap"><div className="flex items-center gap-2"><Users className="h-5 w-5 text-primary" /><h2 className="font-display text-xl font-bold">Lista de espera</h2><Badge variant="secondary">{list.data?.count ?? 0}</Badge></div><div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => setQr(true)}><QrCode className="h-4 w-4 mr-2" />QR da espera</Button><Button size="sm" onClick={() => setAdd(true)}><Plus className="h-4 w-4 mr-2" />Adicionar cliente</Button></div></div>
    <div className="flex gap-2"><Button size="sm" variant={!history ? "secondary" : "ghost"} onClick={() => setParams(prev => { prev.delete("esperaHistorico"); prev.delete("esperaPagina"); return prev; })}>Em espera</Button><Button size="sm" variant={history ? "secondary" : "ghost"} onClick={() => setParams(prev => { prev.set("esperaHistorico", "sim"); prev.delete("esperaPagina"); return prev; })}>Histórico</Button></div>
    {list.isLoading ? <p role="status">Carregando lista...</p> : list.isError ? <div role="alert">Não foi possível carregar a lista. <Button variant="link" onClick={() => list.refetch()}>Tentar novamente</Button></div> : !list.data?.rows.length ? <p className="text-sm text-muted-foreground">{history ? "Nenhum cadastro no histórico." : "Nenhum cliente aguardando."}</p> : <div className="divide-y divide-border">{list.data.rows.map(entry => <article key={entry.id} className="py-3 flex flex-wrap justify-between gap-3"><div><div className="flex items-center gap-2"><h3 className="font-semibold">{entry.name}</h3><Badge variant="outline">{waitlistStatusLabels[entry.status]}</Badge></div><p className="text-sm text-muted-foreground">{entry.party_size} pessoa(s) · {entry.phone}</p>{entry.notified_table_name && <p className="text-sm font-medium text-primary">Aviso enviado: mesa {entry.notified_table_name}</p>}<p className="text-xs text-muted-foreground">Entrada: {new Date(entry.created_at).toLocaleString("pt-BR")}</p></div>{["waiting", "called"].includes(entry.status) && <div className="flex gap-2 items-center flex-wrap">{entry.status === "waiting" && <Button size="sm" variant="outline" disabled={status.isPending} onClick={() => status.mutate({ id: entry.id, value: "called" })}>Marcar chamado</Button>}<Button size="sm" disabled={status.isPending} onClick={() => status.mutate({ id: entry.id, value: "seated" })}>Marcar atendido</Button><Button size="sm" variant="ghost" disabled={status.isPending} onClick={() => status.mutate({ id: entry.id, value: "cancelled" })}>Cancelar espera</Button></div>}</article>)}</div>}
    {(page > 0 || (list.data?.count ?? 0) > 20) && <div className="flex items-center justify-between"><Button variant="outline" disabled={page === 0} onClick={() => changePage(page - 1)}>Anterior</Button><span>Página {page + 1}</span><Button variant="outline" disabled={(page + 1) * 20 >= (list.data?.count ?? 0)} onClick={() => changePage(page + 1)}>Próxima</Button></div>}
    <p className="text-xs text-muted-foreground">Ao liberar uma mesa, o primeiro grupo aguardando com quantidade de pessoas compatível recebe o aviso na própria página da espera. “Marcar chamado” também avisa o cliente que acompanha pelo link privado.</p>
    <Dialog open={add} onOpenChange={setAdd}><DialogContent><DialogHeader><DialogTitle>Adicionar à lista de espera</DialogTitle></DialogHeader><WaitlistForm tenantId={tenantId} onSuccess={() => { setAdd(false); client.invalidateQueries({ queryKey: ["waitlist", tenantId] }); }} /></DialogContent></Dialog>
    <Dialog open={qr} onOpenChange={setQr}><DialogContent className="sm:max-w-sm"><DialogHeader><DialogTitle>QR da lista de espera</DialogTitle></DialogHeader><div className="flex flex-col items-center gap-4"><Link to={path} aria-label="Abrir cadastro da lista de espera"><QRCodeSVG value={`${publicOrigin()}${path}`} size={220} /></Link><p className="text-sm text-center text-muted-foreground">Cliente escaneia para informar nome, telefone e quantidade de pessoas, sem precisar de conta.</p><InputLink value={`${publicOrigin()}${path}`} /></div></DialogContent></Dialog>
  </section>;
}
function InputLink({ value }: { value: string }) { return <div className="w-full space-y-2"><p className="text-xs break-all text-muted-foreground">{value}</p><Button className="w-full" variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(value); toast.success("Link copiado!"); } catch { toast.error("Não foi possível copiar. Copie o endereço mostrado."); } }}>Copiar link da espera</Button></div>; }
