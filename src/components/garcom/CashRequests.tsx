import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cashChange } from "@/lib/cash-payment";
import { toast } from "sonner";
type CashRequest = { id: string; name: string; amount_cents: number; status: string; received_cents: number | null; change_cents: number | null };
export default function CashRequests({ tableId }: { tableId: string }) {
  const client = useQueryClient();
  const list = useQuery({ queryKey: ["cash-requests", tableId], refetchInterval: 5000, queryFn: async () => {
    const { data, error } = await supabase.rpc("list_table_cash_requests", { _table_id: tableId });
    if (error) throw error;
    return data as unknown as CashRequest[];
  } });
  const confirm = useMutation({ mutationFn: async ({ id, received }: { id: string; received: number }) => {
    const { error } = await supabase.rpc("confirm_guest_cash", { _charge_id: id, _received_cents: received });
    if (error) throw error;
  }, onSuccess: () => { void client.invalidateQueries({ queryKey: ["cash-requests", tableId] }); void client.invalidateQueries({ queryKey: ["table-bill", tableId] }); void client.invalidateQueries({ queryKey: ["tables"] }); toast.success("Recebimento confirmado. Entregue o troco informado ao cliente."); }, onError: () => toast.error("Não foi possível confirmar. Atualize a conta e confira o valor recebido.") });
  if (list.isError) return <p role="alert">Não foi possível consultar os pagamentos em dinheiro. <Button variant="link" onClick={() => list.refetch()}>Tentar novamente</Button></p>;
  if (!list.data?.length) return null;
  return <section aria-label="Pagamentos em dinheiro" className="space-y-3"><h2 className="font-bold">Pagamentos em dinheiro</h2>{list.data.map(entry => <CashReceipt key={entry.id} entry={entry} busy={confirm.isPending} onConfirm={received => confirm.mutate({ id: entry.id, received })} />)}</section>;
}
function CashReceipt({ entry, busy, onConfirm }: { entry: CashRequest; busy: boolean; onConfirm: (received: number) => void }) {
  const [received, setReceived] = useState("");
  const change = cashChange(entry.amount_cents, received);
  const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return <article className="rounded-xl border border-border bg-card p-4 space-y-3"><h3 className="font-semibold">{entry.name} · {money(entry.amount_cents)}</h3>{entry.status === "paid" ? <p>Recebido: {money(entry.received_cents ?? 0)} · Troco: {money(entry.change_cents ?? 0)} · Confirmado</p> : <>
    <Label htmlFor={`cash-${entry.id}`}>Valor recebido de {entry.name}</Label><Input id={`cash-${entry.id}`} inputMode="decimal" placeholder="0,00" value={received} onChange={e => setReceived(e.target.value)} disabled={busy} />
    {change ? <p role="status" className="font-bold text-primary">Troco: {money(change.changeCents)}</p> : <p className="text-sm text-muted-foreground">Informe um valor igual ou maior que {money(entry.amount_cents)}.</p>}
    <Button disabled={!change || busy} onClick={() => change && onConfirm(change.receivedCents)}>{busy ? "Confirmando..." : "Confirmar recebimento e finalizar"}</Button>
  </>}</article>;
}