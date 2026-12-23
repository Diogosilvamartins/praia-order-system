import { useCallback, useEffect, useMemo, useState } from "react";
import { CardPayment, initMercadoPago } from "@mercadopago/sdk-react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CardCharge, CardData, CardResult } from "@/lib/mercadopago";

type Props = {
  charge: CardCharge | null;
  /** Envia o token do cartão ao servidor, que faz o pagamento no Mercado Pago. */
  pay: (id: string, card: CardData) => Promise<CardResult>;
  onPaid: (id: string) => void;
  onClose: () => void;
  /** Máximo de parcelas oferecidas. */
  maxInstallments?: number;
};

type BrickForm = {
  token: string;
  payment_method_id: string;
  issuer_id?: string | number | null;
  installments: number;
  payer?: { identification?: { type?: string; number?: string } };
};

/** Formulário de cartão do Mercado Pago dentro do sistema: o cliente paga sem conta e sem sair da tela. */
export function MercadoPagoCardDialog({ charge, pay, onPaid, onClose, maxInstallments = 1 }: Props) {
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setReady(false);
    setMessage(null);
  }, [charge?.id]);

  // A chave pública é a da conta que recebe (estabelecimento ou sistema)
  if (charge) initMercadoPago(charge.public_key, { locale: "pt-BR" });

  // Objetos estáveis: o formulário é remontado sempre que uma destas referências muda
  const initialization = useMemo(
    () => (charge ? { amount: charge.amount_cents / 100, payer: { email: charge.payer_email } } : null),
    [charge],
  );
  const customization = useMemo(
    () => ({ paymentMethods: { minInstallments: 1, maxInstallments }, visual: { hideFormTitle: true } }),
    [maxInstallments],
  );
  const chargeId = charge?.id;
  const onSubmit = useCallback(async (form: BrickForm) => {
    if (!chargeId) return;
    setMessage(null);
    let result: CardResult;
    try {
      result = await pay(chargeId, {
        token: form.token,
        payment_method_id: form.payment_method_id,
        issuer_id: form.issuer_id ?? null,
        installments: Number(form.installments) || 1,
        identification: form.payer?.identification ?? null,
      });
    } catch (e) {
      setMessage((e as Error).message);
      throw e; // o formulário volta a aceitar uma nova tentativa
    }
    if (result.paid) return onPaid(chargeId);
    setMessage(result.message ?? "Pagamento recusado. Tente outro cartão.");
    throw new Error(result.status ?? "rejected");
  }, [chargeId, pay, onPaid]);
  const onReady = useCallback(() => setReady(true), []);
  const onError = useCallback((error: unknown) => {
    console.error("Mercado Pago card form:", error);
    setReady(true);
    setMessage("Não foi possível carregar o formulário do cartão. Feche e tente de novo.");
  }, []);

  return (
    <Dialog open={!!charge} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pagar com cartão</DialogTitle>
          <DialogDescription>
            {charge && (
              <>
                Total de{" "}
                <strong className="text-foreground">
                  {(charge.amount_cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                </strong>
                . Pagamento seguro pelo Mercado Pago, sem precisar de conta.
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        {message && (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {message}
          </p>
        )}
        {!ready && (
          <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando o formulário do cartão...
          </p>
        )}
        {initialization && (
          <div className="rounded-lg bg-white p-1">
            <CardPayment
              initialization={initialization}
              customization={customization}
              locale="pt-BR"
              onSubmit={onSubmit as never}
              onReady={onReady}
              onError={onError}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
