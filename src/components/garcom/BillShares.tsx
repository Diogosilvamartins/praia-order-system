import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { useTableBill, type BillItem, type GuestBill } from "@/hooks/use-table-bill";
import { parseShareAmount, shareParts } from "@/lib/bill-split";

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
type Change = { itemId: string | null; shares: { guest_id: string; amount_cents: number | null }[]; mode: "item" | "equal" | "own" };

/** Rateio da conta por pessoa. Só a equipe altera; o cliente apenas vê a própria parte. */
export default function BillShares({ tableId }: { tableId: string }) {
  const client = useQueryClient();
  const { data: bill, isError, refetch } = useTableBill(tableId);
  const [editing, setEditing] = useState<BillItem | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [payer, setPayer] = useState("");
  const assign = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("staff_assign_entire_bill", { _table_id: tableId, _guest_id: payer });
      if (error) throw error;
    },
    onSuccess: () => { setAssigning(false); setPayer(""); void client.invalidateQueries({ queryKey: ["table-bill", tableId] }); toast.success("Conta inteira atribuída à pessoa escolhida."); },
    onError: (error: Error) => toast.error(error.message.includes("bill_locked") ? "Há pagamento em andamento ou confirmado. A divisão não pode mais ser alterada." : "Não foi possível atribuir a conta. Atualize e tente novamente."),
  });
  const save = useMutation({
    mutationFn: async ({ itemId, shares, mode }: Change) => {
      const { error } = await supabase.rpc("staff_set_item_shares", { _table_id: tableId, _item_id: itemId, _shares: shares, _mode: mode });
      if (error) throw error;
    },
    onSuccess: () => { setEditing(null); void client.invalidateQueries({ queryKey: ["table-bill", tableId] }); toast.success("Divisão atualizada."); },
    onError: (error: Error) => toast.error(error.message.includes("bill_locked") ? "Há pagamento em andamento ou confirmado. A divisão não pode mais ser alterada." : "Não foi possível atualizar a divisão. Confira os valores."),
  });

  if (isError) return <p role="alert">Não foi possível carregar a divisão da conta. <Button variant="link" onClick={() => refetch()}>Tentar novamente</Button></p>;
  if (!bill || bill.guests.length === 0) return null;
  const items = bill.items ?? [];
  const locked = !!bill.locked || save.isPending || assign.isPending;
  const unassigned = items.filter((item) => !item.shares?.length);

  return (
    <section aria-label="Divisão da conta por pessoa" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">Divisão da conta por pessoa</h2>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={locked} onClick={() => save.mutate({ itemId: null, shares: [], mode: "own" })}>Cada um paga o que pediu</Button>
          <Button size="sm" variant="outline" disabled={locked || bill.guests.length < 2} onClick={() => save.mutate({ itemId: null, shares: [], mode: "equal" })}>Dividir tudo igualmente</Button>
          <Button size="sm" variant="outline" disabled={locked || !items.length} onClick={() => { setPayer(""); setAssigning(true); }}>Uma pessoa paga tudo</Button>
        </div>
      </div>
      {bill.locked && <p className="text-sm text-muted-foreground">Há pagamento em andamento ou confirmado: a divisão não pode mais ser alterada.</p>}
      {unassigned.length > 0 && (
        <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 space-y-2">
          <h3 className="font-semibold text-destructive">Produtos sem responsável</h3>
          {unassigned.map((item) => <ItemRow key={item.id} item={item} cents={item.total_cents} locked={locked} onEdit={() => setEditing(item)} />)}
        </div>
      )}
      {bill.guests.map((guest) => {
        const mine = items.filter((item) => item.shares?.some((s) => s.guest_id === guest.id));
        return (
          <article key={guest.id} aria-label={`Conta de ${guest.name}`} className="rounded-xl border border-border bg-card p-4 space-y-2">
            <div className="flex justify-between gap-3">
              <h3 className="font-semibold">{guest.name}</h3>
              <span className="text-sm font-semibold">{money(guest.total_cents)} · {guest.paid_cents >= guest.total_cents && guest.total_cents > 0 ? "Pago" : guest.pending ? "Em andamento" : "A pagar"}</span>
            </div>
            {mine.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum produto neste nome.</p> : mine.map((item) => (
              <ItemRow key={item.id} item={item} cents={item.shares!.find((s) => s.guest_id === guest.id)!.cents} locked={locked} onEdit={() => setEditing(item)} />
            ))}
            {guest.fee_cents > 0 && <p className="text-xs text-muted-foreground">Inclui {money(guest.fee_cents)} de taxa de serviço.</p>}
          </article>
        );
      })}
      {editing && <ShareDialog key={editing.id} item={editing} guests={bill.guests} busy={save.isPending} onClose={() => setEditing(null)} onSave={(shares) => save.mutate({ itemId: editing.id, shares, mode: "item" })} />}
      <Dialog open={assigning} onOpenChange={(open) => { if (!assign.isPending) setAssigning(open); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Uma pessoa paga tudo</DialogTitle>
            <DialogDescription>Todos os produtos e a taxa de serviço ficarão no nome da pessoa escolhida. Isso substitui o rateio atual, mas não confirma o pagamento.</DialogDescription>
          </DialogHeader>
          <p className="font-semibold">Total da conta: {money(bill.total_cents)}</p>
          <Select value={payer} onValueChange={setPayer} disabled={assign.isPending}>
            <SelectTrigger aria-label="Quem vai pagar a conta inteira?"><SelectValue placeholder="Escolha a pessoa" /></SelectTrigger>
            <SelectContent>{bill.guests.map((guest) => <SelectItem key={guest.id} value={guest.id}>{guest.name}</SelectItem>)}</SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" disabled={assign.isPending} onClick={() => setAssigning(false)}>Cancelar</Button>
            <Button disabled={!payer || locked} onClick={() => assign.mutate()}>{assign.isPending ? "Salvando..." : "Atribuir conta inteira"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function ItemRow({ item, cents, locked, onEdit }: { item: BillItem; cents: number; locked: boolean; onEdit: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <div className="min-w-0">
        <p>{item.quantity}x {item.name} <span className="text-xs text-muted-foreground">· Pedido #{item.order_number}</span></p>
        {cents !== item.total_cents && <p className="text-xs text-muted-foreground">Dividido · total do produto {money(item.total_cents)}</p>}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className="font-medium">{money(cents)}</span>
        <Button size="sm" variant="outline" disabled={locked} onClick={onEdit} aria-label={`Alterar quem paga ${item.name}`}>Alterar</Button>
      </div>
    </div>
  );
}

function ShareDialog({ item, guests, busy, onClose, onSave }: { item: BillItem; guests: GuestBill[]; busy: boolean; onClose: () => void; onSave: (shares: Change["shares"]) => void }) {
  const [chosen, setChosen] = useState<Record<string, string>>(() => Object.fromEntries((item.shares ?? []).map((s) => [s.guest_id, s.fixed ? (s.cents / 100).toFixed(2).replace(".", ",") : ""])));
  const entries = Object.entries(chosen).map(([guestId, text]) => ({ guestId, amountCents: parseShareAmount(text) }));
  const valid = entries.every((e) => e.amountCents !== undefined);
  const parts = valid ? shareParts(item.total_cents, entries as { guestId: string; amountCents: number | null }[]) : null;
  const toggle = (id: string, on: boolean) => setChosen((prev) => { const next = { ...prev }; if (on) next[id] = ""; else delete next[id]; return next; });
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{item.quantity}x {item.name} · {money(item.total_cents)}</DialogTitle>
          <DialogDescription>Marque quem paga este produto. Deixe o valor em branco para dividir igualmente, ou informe quanto a pessoa paga.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {guests.map((guest) => {
            const on = guest.id in chosen;
            return (
              <div key={guest.id} className="flex items-center gap-3">
                <Checkbox id={`share-${guest.id}`} checked={on} onCheckedChange={(value) => toggle(guest.id, value === true)} />
                <label htmlFor={`share-${guest.id}`} className="flex-1 text-sm font-medium">{guest.name}</label>
                {on && <Input className="w-28" inputMode="decimal" placeholder="Valor (R$)" aria-label={`Valor de ${guest.name}`} value={chosen[guest.id]} onChange={(e) => setChosen((prev) => ({ ...prev, [guest.id]: e.target.value }))} />}
                <span className="w-20 text-right text-sm text-muted-foreground">{on && parts ? money(parts[guest.id] ?? 0) : "—"}</span>
              </div>
            );
          })}
          {!parts && <p role="alert" className="text-sm text-destructive">{entries.length === 0 ? "Marque pelo menos uma pessoa." : `Os valores precisam somar ${money(item.total_cents)} ou deixar alguém sem valor para ficar com o restante.`}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={!parts || busy} onClick={() => onSave(entries.map((e) => ({ guest_id: e.guestId, amount_cents: e.amountCents ?? null })))}>{busy ? "Salvando..." : "Salvar divisão"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
