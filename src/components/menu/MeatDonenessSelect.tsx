import { MEAT_DONENESS, MeatDoneness } from "@/lib/meat-doneness";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
export default function MeatDonenessSelect({ name, enabled, value, quantity, onChange }: { name: string; enabled: boolean; value?: MeatDoneness; quantity: number; onChange: (value?: MeatDoneness) => void }) {
  if (!enabled) return null;
  return <div className="mt-2 space-y-1">
    <p className="text-xs text-muted-foreground">Ponto da carne (opcional)</p>
    <Select value={value ?? "none"} onValueChange={v => onChange(v === "none" ? undefined : v as MeatDoneness)}>
      <SelectTrigger className="h-9 text-xs" aria-label={`Ponto da carne de ${name}`}><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value="none">Não informar / não se aplica</SelectItem>{MEAT_DONENESS.map(point => <SelectItem key={point} value={point}>{point}</SelectItem>)}</SelectContent>
    </Select>
    {quantity > 1 && value && <p className="text-xs text-muted-foreground">Este ponto vale para as {quantity} unidades deste item.</p>}
  </div>;
}
