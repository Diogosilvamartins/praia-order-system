import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { CheckCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function PagamentoSucesso() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const sessionId = searchParams.get("session_id");
  const [orderInfo, setOrderInfo] = useState<{ order_id: string; order_number: number } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!sessionId) {
      setLoading(false);
      return;
    }

    const pollForOrder = async () => {
      // Poll for the order created by the webhook
      for (let i = 0; i < 15; i++) {
        const { data } = await supabase
          .from("app_settings")
          .select("value")
          .eq("key", `stripe_session_${sessionId}`)
          .maybeSingle();

        if (data?.value) {
          const info = JSON.parse(data.value);
          setOrderInfo(info);
          setLoading(false);
          return;
        }

        await new Promise((r) => setTimeout(r, 2000));
      }
      setLoading(false);
    };

    pollForOrder();
  }, [sessionId]);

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
                onClick={() => navigate("/menu")}
                className="w-full"
              >
                Voltar ao Cardápio
              </Button>
            </div>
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
              onClick={() => navigate("/menu")}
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
