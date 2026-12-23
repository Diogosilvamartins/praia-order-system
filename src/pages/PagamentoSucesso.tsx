import { lastMenuPath } from "@/lib/pay-tab";
import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { CheckCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { pixReturnParams } from "@/lib/pix";

export default function PagamentoSucesso() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const sessionId = searchParams.get("session_id");
  const [orderInfo, setOrderInfo] = useState<{ order_id: string; order_number: number } | null>(null);
  const [loading, setLoading] = useState(true);

  const pixNsu = searchParams.get("order_nsu");
  const [pixPending, setPixPending] = useState(false);

  // Volta do Pix (InfinitePay): confirma o pagamento antes de mostrar o resultado.
  useEffect(() => {
    if (!pixNsu) return;
    let stop = false;
    (async () => {
      for (let i = 0; i < 10 && !stop; i++) {
        const { data } = await supabase.functions.invoke("infinitepay", {
          body: { action: "confirm", ...pixReturnParams(searchParams) },
        });
        if (data?.paid) {
          if (data.order_id) setOrderInfo({ order_id: data.order_id, order_number: data.order_number });
          setLoading(false);
          return;
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
      if (!stop) { setPixPending(true); setLoading(false); }
    })();
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pixNsu]);

  // Volta do Mercado Pago: confirma no servidor antes de mostrar o resultado.
  const mpRef = searchParams.get("mp_ref");
  useEffect(() => {
    if (!mpRef) return;
    let stop = false;
    (async () => {
      for (let i = 0; i < 10 && !stop; i++) {
        const { data } = await supabase.functions.invoke("mp-create-order-payment", { body: { action: "status", id: mpRef } });
        if (data?.paid) {
          if (data.order_id) setOrderInfo({ order_id: data.order_id, order_number: data.order_number });
          setLoading(false);
          return;
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
      if (!stop) { setPixPending(true); setLoading(false); }
    })();
    return () => { stop = true; };
  }, [mpRef]);

  useEffect(() => {
    if (pixNsu || mpRef) return;
    if (!sessionId) {
      setLoading(false);
      return;
    }

    const pollForOrder = async () => {
      // Poll for the order created by the webhook
      for (let i = 0; i < 15; i++) {
        const { data: value } = await supabase.rpc("get_payment_session", {
          _session_id: sessionId,
        });

        if (value) {
          const info = JSON.parse(value);
          setOrderInfo(info);
          setLoading(false);
          return;
        }

        await new Promise((r) => setTimeout(r, 2000));
      }
      setLoading(false);
    };

    pollForOrder();
  }, [sessionId, pixNsu, mpRef]);

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="text-center max-w-md space-y-6">
        {loading ? (
          <>
            <Loader2 className="h-16 w-16 text-primary mx-auto animate-spin" />
            <h1 className="text-2xl font-display font-bold text-foreground">
              Processando pagamento...
            </h1>
            <p className="text-muted-foreground">Aguarde enquanto confirmamos seu pedido</p>
          </>
        ) : orderInfo ? (
          <>
            <CheckCircle className="h-16 w-16 text-green-500 mx-auto" />
            <h1 className="text-2xl font-display font-bold text-foreground">
              Pagamento confirmado! 🎉
            </h1>
            <p className="text-muted-foreground">
              Seu pedido <strong>#{orderInfo.order_number}</strong> foi criado com sucesso.
            </p>
            <div className="flex flex-col gap-3">
              <Button
                size="lg"
                onClick={() => navigate(`/rastreio/${orderInfo.order_id}`)}
                className="w-full"
              >
                Acompanhar Pedido
              </Button>
              <Button
                variant="outline"
                onClick={() => navigate(lastMenuPath())}
                className="w-full"
              >
                Voltar ao Cardápio
              </Button>
            </div>
          </>
        ) : pixPending ? (
          <>
            <Loader2 className="h-16 w-16 text-muted-foreground mx-auto" />
            <h1 className="text-2xl font-display font-bold text-foreground">Pagamento ainda não confirmado</h1>
            <p className="text-muted-foreground">
              Não recebemos a confirmação do Pix. Se você já pagou, mostre o comprovante ao atendente.
            </p>
            <Button variant="outline" onClick={() => navigate(lastMenuPath())} className="w-full">Voltar ao Cardápio</Button>
          </>
        ) : pixNsu ? (
          <>
            <CheckCircle className="h-16 w-16 text-green-500 mx-auto" />
            <h1 className="text-2xl font-display font-bold text-foreground">Pagamento confirmado! 🎉</h1>
            <p className="text-muted-foreground">Recebemos o pagamento da sua conta. Obrigado!</p>
          </>
        ) : (
          <>
            <CheckCircle className="h-16 w-16 text-green-500 mx-auto" />
            <h1 className="text-2xl font-display font-bold text-foreground">
              Pagamento recebido! 🎉
            </h1>
            <p className="text-muted-foreground">
              Seu pedido está sendo processado. Em breve você poderá acompanhá-lo.
            </p>
            <Button
              variant="outline"
              onClick={() => navigate(lastMenuPath())}
              className="w-full"
            >
              Voltar ao Cardápio
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
