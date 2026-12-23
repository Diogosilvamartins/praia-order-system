import { useCallback, useState } from "react";
import { CreditCard, Loader2, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MercadoPagoPixDialog } from "@/components/MercadoPagoPixDialog";
import { useTenant } from "@/hooks/useTenant";
import { invokeMp, type PixCharge } from "@/lib/mercadopago";
import { closePayTab, goToPay, openPayTab } from "@/lib/pay-tab";
import { cn } from "@/lib/utils";

const EMAIL_KEY = "mp-payer-email";
const FN = "mp-create-order-payment";

type Props = {
  /** O que cobrar: conta da mesa ({ kind: "mesa", orderIds }) ou pedido novo ({ kind: "pedido", items, ... }). Null = nada a cobrar. */
  buildBody: () => Record<string, unknown> | null;
  /** Garçom e caixa: o Pix é gerado direto, sem pedir e-mail ao cliente. */
  staff?: boolean;
  disabled?: boolean;
  buttonClassName?: string;
  /** Chamado quando o Pix é confirmado, com o código da cobrança. */
  onPaid?: (chargeId: string) => void;
};

/** Botões de Pix (QR Code na tela) e cartão pelo Mercado Pago, na conta do estabelecimento. */
export function MercadoPagoOrderPay({ buildBody, staff, disabled, buttonClassName, onPaid }: Props) {
  const { tenantId } = useTenant();
  const [busy, setBusy] = useState<"pix" | "card" | null>(null);
  const [askEmail, setAskEmail] = useState(false);
  const [email, setEmail] = useState(() => localStorage.getItem(EMAIL_KEY) ?? "");
  const [charge, setCharge] = useState<PixCharge | null>(null);

  const body = (method: "pix" | "card") => {
    const base = buildBody();
    if (!base) {
      toast.error("Ainda não há itens para cobrança");
      return null;
    }
    return { action: "create", method, ...(base.kind === "pedido" ? { tenantId } : {}), ...base };
  };

  const payPix = async () => {
    const clean = email.trim();
    if (!staff && !/^\S+@\S+\.\S+$/.test(clean)) return toast.error("Informe um e-mail válido");
    const request = body("pix");
    if (!request) return;
    setBusy("pix");
    try {
      const created = await invokeMp<PixCharge>(FN, staff ? request : { ...request, payerEmail: clean });
      if (!staff) localStorage.setItem(EMAIL_KEY, clean);
      setAskEmail(false);
      setCharge(created);
    } catch (e) {
      toast.error((e as Error).message, { duration: 12000 });
    } finally {
      setBusy(null);
    }
  };

  const payCard = async () => {
    const request = body("card");
    if (!request) return;
    // A aba precisa abrir no próprio clique, senão o navegador bloqueia
    const tab = openPayTab(true);
    setBusy("card");
    try {
      const created = await invokeMp<{ url?: string }>(FN, request);
      if (!created.url) throw new Error("O Mercado Pago não devolveu a página de pagamento");
      goToPay(tab, created.url);
    } catch (e) {
      closePayTab(tab);
      toast.error((e as Error).message, { duration: 12000 });
    } finally {
      setBusy(null);
    }
  };

  const check = useCallback(async (id: string) => {
    const status = await invokeMp<{ paid?: boolean }>(FN, { action: "status", id });
    return !!status.paid;
  }, []);

  const paid = useCallback((id: string) => {
    setCharge(null);
    toast.success("Pagamento confirmado!");
    onPaid?.(id);
  }, [onPaid]);

  return (
    <>
      <Button variant="outline" className={cn("gap-2", buttonClassName)} onClick={() => (staff ? payPix() : setAskEmail(true))} disabled={disabled || busy !== null}>
        {staff && busy === "pix" ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
        <span className="truncate">{staff && busy === "pix" ? "Gerando..." : "Pagar com Pix"}</span>
      </Button>
      <Button variant="outline" className={cn("gap-2", buttonClassName)} onClick={payCard} disabled={disabled || busy !== null}>
        {busy === "card" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
        <span className="truncate">{busy === "card" ? "Abrindo..." : "Pagar com cartão"}</span>
      </Button>

      <Dialog open={askEmail} onOpenChange={setAskEmail}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Pagar com Pix</DialogTitle>
            <DialogDescription>O Mercado Pago pede um e-mail para gerar o Pix e enviar o comprovante.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="mp-payer-email">Seu e-mail</Label>
            <Input id="mp-payer-email" type="email" autoComplete="email" maxLength={200} value={email} placeholder="voce@email.com" onChange={(e) => setEmail(e.target.value)} />
          </div>
          <DialogFooter>
            <Button onClick={payPix} disabled={busy !== null} className="w-full gap-2">
              {busy === "pix" ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
              {busy === "pix" ? "Gerando..." : "Gerar QR Code"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <MercadoPagoPixDialog charge={charge} check={check} onPaid={paid} onClose={() => setCharge(null)} />
    </>
  );
}
