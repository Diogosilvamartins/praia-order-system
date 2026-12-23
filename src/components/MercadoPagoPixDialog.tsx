import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { PixCharge } from "@/lib/mercadopago";

type Props = {
  charge: PixCharge | null;
  /** Pergunta ao servidor se o Pix já foi pago. */
  check: (id: string) => Promise<boolean>;
  onPaid: (id: string) => void;
  onClose: () => void;
};

/** QR Code e copia e cola do Pix; fecha sozinho quando o Mercado Pago confirma o pagamento. */
export function MercadoPagoPixDialog({ charge, check, onPaid, onClose }: Props) {
  const { data: paid } = useQuery({
    queryKey: ["mercadopago-pix-paid", charge?.id],
    enabled: !!charge,
    refetchInterval: (query) => (query.state.data ? false : 4000),
    queryFn: () => check(charge!.id),
  });
  const notified = useRef<string | null>(null);
  useEffect(() => {
    if (paid && charge && notified.current !== charge.id) {
      notified.current = charge.id;
      onPaid(charge.id);
    }
  }, [paid, charge, onPaid]);

  return (
    <Dialog open={!!charge} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Pague com Pix</DialogTitle>
          <DialogDescription>
            Aponte a câmera do aplicativo do seu banco ou copie o código. Esta tela fecha sozinha quando o pagamento for confirmado.
          </DialogDescription>
        </DialogHeader>
        {charge && (
          <div className="space-y-4">
            <p className="text-center text-2xl font-bold text-foreground">
              {(charge.amount_cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
            </p>
            <div className="mx-auto w-fit rounded-xl bg-white p-3">
              <QRCodeSVG value={charge.qr_code} size={208} />
            </div>
            <div className="flex gap-2">
              <Input readOnly aria-label="Código Pix copia e cola" value={charge.qr_code} className="font-mono text-xs" />
              <Button
                type="button"
                variant="outline"
                className="shrink-0 gap-2"
                onClick={() => {
                  navigator.clipboard.writeText(charge.qr_code);
                  toast.success("Código Pix copiado!");
                }}
              >
                <Copy className="h-4 w-4" /> Copiar
              </Button>
            </div>
            <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Aguardando o pagamento...
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
