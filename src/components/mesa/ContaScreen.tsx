import { useCallback, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { User, Users, Receipt, Loader2 } from "lucide-react";
import { useMercadoPagoOnline } from "@/hooks/use-mercadopago";
import { MercadoPagoOrderPay } from "@/components/MercadoPagoOrderPay";
import { useTableBill } from "@/hooks/use-table-bill";
import { usePaymentMethods } from "@/hooks/use-payment-methods";

type Props = {
  tableId: string;
  guest: { id: string; name: string; phone: string; session_token: string };
  /** Taxa de serviço do estabelecimento, em %, somada ao consumo. */
  serviceFeePercent?: number;
  onRefresh: () => void;
};

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Conta do cliente: só o que ele pediu e a parte dele. O rateio é feito pelo garçom. */
export default function ContaScreen({ tableId, guest, serviceFeePercent = 0, onRefresh }: Props) {
  const { data: bill, isLoading, isError, refetch: refreshBill } = useTableBill(tableId, guest.session_token);
  const myShare = bill?.guests[0];
  const items = bill?.items ?? [];
  const paid = !!myShare && myShare.total_cents > 0 && myShare.paid_cents >= myShare.total_cents;
  const canPayShare = !!myShare && myShare.total_cents > myShare.paid_cents;
  const { cash } = usePaymentMethods();
  const mercadoPagoOnline = useMercadoPagoOnline();
  const [requestingCash, setRequestingCash] = useState(false);
  const [requestingBill, setRequestingBill] = useState(false);

  const requestCash = async () => {
    setRequestingCash(true);
    try {
      const { error } = await supabase.rpc("request_guest_cash", { _table_id: tableId, _token: guest.session_token });
      if (error) throw error;
      toast.success("Pagamento em dinheiro solicitado. Aguarde o garçom conferir e confirmar o recebimento.");
      onRefresh(); await refreshBill();
    } catch { toast.error("Não foi possível solicitar dinheiro. Confira se já existe pagamento em andamento."); }
    finally { setRequestingCash(false); }
  };

  const handleRequestBill = async () => {
    setRequestingBill(true);
    try {
      const { data: ok, error } = await supabase.rpc("guest_update_table", { _token: guest.session_token, _table_id: tableId, _status: "bill_requested" });
      if (error || !ok) throw error ?? new Error("guest_update_table failed");
      toast.success("Conta solicitada! O garçom já foi avisado.");
      onRefresh();
    } catch { toast.error("Erro ao solicitar conta"); }
    finally { setRequestingBill(false); }
  };

  // O valor é calculado no servidor a partir da parte deste cliente
  const mercadoPagoBody = useCallback(() => canPayShare ? { kind: "guest_share", tableId, guestToken: guest.session_token } : null, [canPayShare, tableId, guest.session_token]);

  return (
    <div className="flex-1 overflow-y-auto p-4 pb-28 space-y-4">
      <section aria-label="Minha conta" className="bg-primary/10 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">Minha conta ({guest.name})</h2>
          </div>
          {myShare && myShare.total_cents > 0 && <Badge variant="secondary">{paid ? "Pago" : myShare.pending ? "Pagamento em andamento" : "A pagar"}</Badge>}
        </div>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando sua conta...</p>
        ) : isError ? (
          <p role="alert" className="text-sm text-destructive">Não foi possível carregar sua conta. <Button variant="link" className="h-auto p-0" onClick={() => refreshBill()}>Tentar novamente</Button></p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Você ainda não tem itens na conta</p>
        ) : (
          <>
            <ul className="space-y-2">
              {items.map((item) => (
                <li key={item.id} className="flex justify-between items-start gap-3 text-sm">
                  <div className="min-w-0">
                    <span className="text-foreground">{item.quantity}x {item.name}</span>
                    {item.my_cents !== item.total_cents && (
                      <p className="flex items-center gap-1 text-xs text-muted-foreground"><Users className="h-3 w-3" />Dividido · sua parte de {money(item.total_cents)}</p>
                    )}
                  </div>
                  <span className="text-foreground font-medium shrink-0">{money(item.my_cents ?? 0)}</span>
                </li>
              ))}
            </ul>
            {myShare && myShare.fee_cents > 0 && (
              <div className="pt-2 border-t border-primary/20 space-y-1 text-sm text-muted-foreground">
                <div className="flex justify-between"><span>Consumo</span><span>{money(myShare.subtotal_cents)}</span></div>
                <div className="flex justify-between"><span>Taxa de serviço ({serviceFeePercent}%)</span><span>{money(myShare.fee_cents)}</span></div>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-primary/20">
              <span className="font-bold text-foreground">Meu total</span>
              <span className="font-bold text-primary text-xl">{money(myShare?.total_cents ?? 0)}</span>
            </div>
          </>
        )}
        <p className="text-xs text-muted-foreground">Aqui aparece somente o que está no seu nome. Para dividir um produto com alguém da mesa, peça ao garçom.</p>
      </section>

      <section aria-label="Pagamento" className="bg-card rounded-2xl border border-border p-4 space-y-3">
        <h3 className="text-sm font-semibold text-foreground">Pagamento</h3>
        <p className="text-xs text-muted-foreground">Escolha como pagar a sua parte. Em dinheiro, aguarde a confirmação do garçom.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {mercadoPagoOnline && (
            <MercadoPagoOrderPay payer={guest} buildBody={mercadoPagoBody} disabled={!canPayShare} buttonClassName="w-full" onPaid={() => { onRefresh(); void refreshBill(); }} />
          )}
          {cash && <Button className="w-full" variant="outline" disabled={!canPayShare || !!myShare?.pending || requestingCash} onClick={requestCash}>{requestingCash ? "Solicitando dinheiro..." : "Pagar em dinheiro"}</Button>}
          <Button variant="outline" className="w-full gap-2" onClick={handleRequestBill} disabled={requestingBill || items.length === 0}>
            {requestingBill ? <Loader2 className="h-4 w-4 animate-spin" /> : <Receipt className="h-4 w-4" />}
            {requestingBill ? "Solicitando..." : "Chamar o garçom para fechar"}
          </Button>
        </div>
      </section>
    </div>
  );
}
