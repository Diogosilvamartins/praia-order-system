import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { AppLayout } from "@/components/AppLayout";
import { useAppSettings } from "@/hooks/use-app-settings";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Save, MessageCircle } from "lucide-react";

export default function Configuracoes() {
  const { getSetting, updateSetting, isLoading } = useAppSettings();
  const [whatsapp, setWhatsapp] = useState("");

  useEffect(() => {
    const saved = getSetting("whatsapp_number");
    if (saved) setWhatsapp(saved);
  }, [getSetting("whatsapp_number")]);

  const handleSave = async () => {
    const cleaned = whatsapp.replace(/\D/g, "");
    if (cleaned.length < 10 || cleaned.length > 15) {
      toast.error("Número inválido. Use o formato: 5533999999999");
      return;
    }
    try {
      await updateSetting.mutateAsync({ key: "whatsapp_number", value: cleaned });
      toast.success("Número do WhatsApp atualizado!");
    } catch {
      toast.error("Erro ao salvar configuração");
    }
  };

  return (
    <AppLayout>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-6"
      >
        <div>
          <h1 className="text-3xl font-display font-bold text-foreground">Configurações</h1>
          <p className="text-muted-foreground mt-1">Ajustes gerais do sistema ⚙️</p>
        </div>

        <div className="glass rounded-xl p-6 max-w-lg space-y-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-[#25D366]/10">
              <MessageCircle className="h-5 w-5 text-[#25D366]" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">WhatsApp para Pedidos</h2>
              <p className="text-sm text-muted-foreground">Número que receberá os pedidos do cardápio público</p>
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-foreground">Número do WhatsApp</label>
            <input
              type="text"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value.replace(/[^0-9]/g, ""))}
              maxLength={15}
              placeholder="5533999999999"
              className="w-full mt-1 px-4 py-2.5 rounded-xl bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition font-mono"
            />
            <p className="text-xs text-muted-foreground mt-1.5">
              Formato: código do país + DDD + número (ex: 5533999799138)
            </p>
          </div>

          <Button
            onClick={handleSave}
            disabled={updateSetting.isPending || isLoading}
            className="gap-2"
          >
            <Save className="h-4 w-4" /> Salvar
          </Button>
        </div>
      </motion.div>
    </AppLayout>
  );
}
