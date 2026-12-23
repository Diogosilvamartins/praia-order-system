import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { TableBill } from "@/hooks/use-table-bill";

type Item = { id: string; quantity: number; unit_price: number; menu_items: { name: string } };
type Props = { bill?: TableBill; items: Item[]; guests: { id: string; name: string }[]; busy: boolean; onAssign: (item: string, guests: string[]) => void; onMode: (mode: "equal" | "own") => void };
export default function BillDivision({ bill, items, guests, busy, onAssign, onMode }: Props) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const locked = busy || !!bill?.guests.some((g) => g.pending || g.paid_cents > 0);
  return (
    <section aria-label="Dividir conta por pessoa" className="bg-card border border-border rounded-2xl p-4 space-y-3">
      <h3 className="font-semibold">Dividir conta por pessoa</h3>
      <p className="text-xs text-muted-foreground">Arraste um produto para um nome ou toque no produto e depois no nome. Para compartilhar, escolha os nomes em “Dividir este item”.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={locked} onClick={() => onMode("own")}>Cada um paga o seu</Button>
        <Button variant="outline" disabled={locked || guests.length < 2} onClick={() => onMode("equal")}>Dividir igualmente</Button>
      </div>
      {locked && <p className="text-sm text-muted-foreground">Divisão protegida: há pagamento em andamento ou confirmado. As partes não podem mais ser redistribuídas.</p>}
      <div className="flex flex-wrap gap-2">
        {items.map((item) => <Button key={item.id} variant={chosen === item.id ? "default" : "outline"} draggable={!locked} disabled={locked} onDragStart={(e) => { setDragging(item.id); e.dataTransfer.setData("text/plain", item.id); }} onDragEnd={() => setDragging(null)} onClick={() => setChosen(item.id)}>{item.quantity}x {item.menu_items.name}</Button>)}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {guests.map((guest) => {
          const share = bill?.guests.find((g) => g.id === guest.id);
          return <button key={guest.id} className="border border-border rounded-xl p-3 text-left bg-background disabled:opacity-70" disabled={locked} aria-label={`Atribuir produto a ${guest.name}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const id = dragging || e.dataTransfer.getData("text/plain"); if (id && items.some((i) => i.id === id)) { onAssign(id, [guest.id]); setChosen(null); } }} onClick={() => { if (chosen) { onAssign(chosen, [guest.id]); setChosen(null); } }}>
            <p className="font-semibold">{guest.name}</p>
            {share && <><p>{(share.total_cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p><p className="text-xs text-muted-foreground">{share.paid_cents >= share.total_cents && share.total_cents > 0 ? "Pago" : share.pending ? "Pagamento em andamento" : "A pagar"}</p></>}
          </button>;
        })}
      </div>
    </section>
  );
}