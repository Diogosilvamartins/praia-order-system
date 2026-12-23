import { lastMenuPath } from "@/lib/pay-tab";
import { useSearchParams, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { CheckCircle, MessageCircle, Copy, ExternalLink, MapPin, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export default function PedidoConfirmado() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const orderId = searchParams.get("pedido") || "";
  const orderNumber = searchParams.get("numero") || "";
  const total = searchParams.get("total") || "0";
  const whatsappUrl = searchParams.get("whatsapp") || "";
  const tipo = searchParams.get("tipo") || "mesa";

  const handleCopyLink = () => {
    if (whatsappUrl) {
      navigator.clipboard.writeText(whatsappUrl);
      toast.success("Link copiado!");
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 via-background to-emerald-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="w-full max-w-md space-y-6"
      >
        {/* Success Icon */}
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
          className="flex justify-center"
        >
          <div className="bg-green-100 rounded-full p-6">
            <CheckCircle className="h-16 w-16 text-green-600" />
          </div>
        </motion.div>

        {/* Title */}
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-bold text-foreground">
            Pedido Criado! 🎉
          </h1>
          {orderNumber && (
            <p className="text-lg text-muted-foreground">
              Pedido <span className="font-bold text-foreground">#{orderNumber}</span>
            </p>
          )}
        </div>

        {/* Order Summary Card */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="bg-card rounded-2xl border shadow-sm p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Total do pedido</span>
            <span className="text-xl font-bold text-foreground">
              R$ {parseFloat(total).toFixed(2)}
            </span>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            {tipo === "delivery" ? (
              <><MapPin className="h-4 w-4" /> Delivery</>
            ) : (
              <><span>🪑</span> Consumo no local</>
            )}
          </div>
        </motion.div>

        {/* WhatsApp CTA */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="space-y-3"
        >
          {whatsappUrl && (
            <p className="text-center text-sm text-muted-foreground">
              Agora envie seu pedido pelo WhatsApp para confirmar:
            </p>
          )}

          {whatsappUrl && (
            <>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-3 bg-[#25D366] hover:bg-[#20bd5a] text-white font-bold py-4 rounded-2xl text-lg transition shadow-lg"
              >
                <MessageCircle className="h-5 w-5" />
                Enviar pelo WhatsApp
                <ExternalLink className="h-4 w-4 opacity-70" />
              </a>

              <button
                onClick={handleCopyLink}
                className="w-full flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-foreground transition py-2"
              >
                <Copy className="h-4 w-4" />
                Copiar link do WhatsApp
              </button>
            </>
          )}
        </motion.div>

        {/* Track Order */}
        {orderId && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
          >
            <Button
              variant="outline"
              className="w-full rounded-2xl py-6 text-base"
              onClick={() => navigate(`/rastreio/${orderId}`)}
            >
              📦 Acompanhar meu pedido
            </Button>
          </motion.div>
        )}

        {/* Back to Menu */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.6 }}
          className="text-center"
        >
          <button
            onClick={() => navigate(lastMenuPath())}
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao cardápio
          </button>
        </motion.div>
      </motion.div>
    </div>
  );
}
