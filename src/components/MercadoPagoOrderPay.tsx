import { useCallback, useEffect, useState } from "react";
import { CreditCard, Loader2, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MercadoPagoCardDialog } from "@/components/MercadoPagoCardDialog";
import { MercadoPagoPixDialog } from "@/components/MercadoPagoPixDialog";
import { useTenant } from "@/hooks/useTenant";
import { invokeMp, type CardCharge, type CardData, type CardResult, type PixCharge } from "@/lib/mercadopago";
import { cn } from "@/lib/utils";

const PAYER_KEY = "mp-payer";
const FN = "mp-create-order-payment";
type Method = "pix" | "card";
type Payer = { name: string; phone: string; email: string };

function savedPayer(): Partial<Payer> {
  try {
    return JSON.parse(localStorage.getItem(PAYER_KEY) ?? "{}") as Partial<Payer>;
  } catch {
    return {};
  }
}

type Props = {
  /** O que cobrar: conta da mesa ({ kind: "mesa", orderIds }) ou pedido novo ({ kind: "pedido", items, ... }). Null = nada a cobrar. */
  buildBody: () => Record<string, unknown> | null;
  /** Garçom e caixa: a cobrança é gerada direto, sem pedir dados ao cliente. */
  staff?: boolean;
  /** Nome e telefone que o cliente já informou (mesa ou cardápio). */
  payer?: { name?: string; phone?: string };
  disabled?: boolean;
  buttonClassName?: string;
  /** Chamado quando o pagamento é confirmado, com o código da cobrança. */
  onPaid?: (chargeId: string) => void;
};

/** Pix (QR Code na tela) e cartão (formulário na tela) pelo Mercado Pago, na conta do estabelecimento, sem cadastro. */
export function MercadoPagoOrderPay({ buildBody, staff, payer, disabled, buttonClassName, onPaid }: Props) {
  const { tenantId } = useTenant();
  const [busy, setBusy] = useState<Method | null>(null);
  const [asking, setAsking] = useState<Method | null>(null);
  const [form, setForm] = useState<Payer>(() => {
    const saved = savedPayer();
    return { name: payer?.name || saved.name || "", phone: payer?.phone || saved.phone || "", email: saved.email || "" };
  });
  const [pix, setPix] = useState<PixCharge | null>(null);
  const [card, setCard] = useState<CardCharge | null>(null);

  // O que o cliente já informou na mesa ou no cardápio entra preenchido
  useEffect(() => {
    setForm((f) => ({ ...f, name: payer?.name || f.name, phone: payer?.phone || f.phone }));
  }, [payer?.name, payer?.phone]);

  const start = async (method: Method) => {
    const base = buildBody();
    if (!base) return toast.error("Ainda não há itens para cobrança");
    const who: Record<string, string> = {};
    if (!staff) {
      const name = form.name.trim();
      const phone = form.phone.trim();
      const email = form.email.trim();
      if (name.length < 2) return toast.error("Informe seu nome");
      if (phone.replace(/\D/g, "").length < 8) return toast.error("Informe seu telefone ou WhatsApp");
      if (email && !/^\S+@\S+\.\S+$/.test(email)) return toast.error("O e-mail informado não é válido");
      who.payerName = name;
      who.payerPhone = phone;
      if (email) who.payerEmail = email;
      localStorage.setItem(PAYER_KEY, JSON.stringify({ name, phone, email }));
    }
    setBusy(method);
    try {
      const created = await invokeMp<PixCharge & CardCharge>(FN, {
        action: "create", method, ...(base.kind === "pedido" ? { tenantId } : {}), ...base, ...who,
      });
      setAsking(null);
      if (method === "pix") setPix(created);
      else setCard(created);
    } catch (e) {
      toast.error((e as Error).message, { duration: 12000 });
    } finally {
      setBusy(null);
    }
  };

  const check = useCallback(async (id: string) => {
    const status = await invokeMp<{ paid?: boolean }>(FN, { action: "status", id });
    return !!status.paid;
  }, []);
  const payCard = useCallback((id: string, data: CardData) => invokeMp<CardResult>(FN, { action: "pay_card", id, card: data }), []);

  const paid = useCallback((id: string) => {
    setPix(null);
    setCard(null);
    toast.success("Pagamento confirmado!");
    onPaid?.(id);
  }, [onPaid]);

  const click = (method: Method) => (staff ? start(method) : setAsking(method));
  const set = (field: keyof Payer) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [field]: e.target.value }));

  return (
    <>
      <Button variant="outline" className={cn("gap-2", buttonClassName)} onClick={() => click("pix")} disabled={disabled || busy !== null}>
        {staff && busy === "pix" ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
        <span className="truncate">{staff && busy === "pix" ? "Gerando..." : "Pagar com Pix"}</span>
      </Button>
      <Button variant="outline" className={cn("gap-2", buttonClassName)} onClick={() => click("card")} disabled={disabled || busy !== null}>
        {staff && busy === "card" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
        <span className="truncate">{staff && busy === "card" ? "Abrindo..." : "Pagar com cartão"}</span>
      </Button>

      <Dialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{asking === "card" ? "Pagar com cartão" : "Pagar com Pix"}</DialogTitle>
            <DialogDescription>Você não precisa ter conta no Mercado Pago. Só o nome e o telefone.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (asking) void start(asking);
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="mp-payer-name">Nome</Label>
              <Input id="mp-payer-name" autoComplete="name" maxLength={120} value={form.name} onChange={set("name")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mp-payer-phone">Telefone / WhatsApp</Label>
              <Input id="mp-payer-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} placeholder="(00) 00000-0000" value={form.phone} onChange={set("phone")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mp-payer-email">E-mail para o recibo (opcional)</Label>
              <Input id="mp-payer-email" type="email" autoComplete="email" maxLength={200} placeholder="voce@email.com" value={form.email} onChange={set("email")} />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={busy !== null} className="w-full gap-2">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : asking === "card" ? <CreditCard className="h-4 w-4" /> : <QrCode className="h-4 w-4" />}
                {busy ? "Aguarde..." : asking === "card" ? "Continuar para o cartão" : "Gerar QR Code"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <MercadoPagoPixDialog charge={pix} check={check} onPaid={paid} onClose={() => setPix(null)} />
      <MercadoPagoCardDialog charge={card} pay={payCard} onPaid={paid} onClose={() => setCard(null)} />
    </>
  );
}
