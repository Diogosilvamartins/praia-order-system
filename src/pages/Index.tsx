import { publicOrigin } from "@/lib/public-url";
import { useTenant } from "@/hooks/useTenant";
import { useState } from "react";
import { motion } from "framer-motion";
import { AppLayout } from "@/components/AppLayout";
import { useOrders } from "@/hooks/use-orders";
import { useTables } from "@/hooks/use-tables";
import { DollarSign, ShoppingBag, TrendingUp, Users, QrCode, Copy, ExternalLink } from "lucide-react";
import { SalesReport } from "@/components/dashboard/SalesReport";
import { WaiterReport } from "@/components/dashboard/WaiterReport";
import { ProfitabilityReport } from "@/components/dashboard/ProfitabilityReport";
import { LowStockAlert } from "@/components/dashboard/LowStockAlert";
import { FeatureGate } from "@/components/FeatureGate";
import { usePlan } from "@/hooks/use-plan";
import { useUserRoles } from "@/hooks/useUserRoles";
import { cn } from "@/lib/utils";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const statusConfig: Record<string, { label: string; color: string }> = {
  novo: { label: "Novo", color: "bg-sun/20 text-foreground" },
  preparando: { label: "Preparando", color: "bg-ocean-light/20 text-ocean-dark" },
  pronto: { label: "Pronto", color: "bg-seafoam/20 text-foreground" },
  entregue: { label: "Entregue", color: "bg-muted text-muted-foreground" },
  cancelado: { label: "Cancelado", color: "bg-destructive/10 text-destructive" },
};

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.08 } },
};

const item = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0 },
};

export default function Dashboard() {
  const { orders, activeOrders, todayTotal, isLoading } = useOrders();
  const { tables } = useTables();
  const [qrOpen, setQrOpen] = useState(false);
  const { activeTenant } = useTenant();
  const plan = usePlan();
  const { isAdmin } = useUserRoles();
  const menuUrl = `${publicOrigin()}/menu${activeTenant ? `/${activeTenant.slug}` : ""}`;

  const stats = [
    { label: "Vendas Hoje", value: `R$ ${todayTotal.toFixed(2)}`, icon: DollarSign, accent: "bg-ocean/10 text-ocean" },
    { label: "Pedidos Ativos", value: activeOrders.length, icon: ShoppingBag, accent: "bg-coral/10 text-coral" },
    { label: "Total Pedidos", value: orders.length, icon: TrendingUp, accent: "bg-seafoam/10 text-foreground" },
    { label: "Mesas", value: tables.length, icon: Users, accent: "bg-sun/10 text-foreground" },
  ];

  return (
    <AppLayout>
      <motion.div variants={container} initial="hidden" animate="show" className="space-y-8">
        <motion.div variants={item}>
          <h1 className="text-3xl font-display font-bold text-foreground">Dashboard</h1>
          <p className="text-muted-foreground mt-1">Visão geral do dia ☀️</p>
        </motion.div>

        {isAdmin && plan.has("stock") && (
          <motion.div variants={item}>
            <LowStockAlert />
          </motion.div>
        )}

        <motion.div variants={item} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {stats.map((stat) => (
            <div key={stat.label} className="glass rounded-xl p-5 hover:shadow-lg transition-shadow">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm text-muted-foreground">{stat.label}</span>
                <div className={cn("p-2 rounded-lg", stat.accent)}>
                  <stat.icon className="h-4 w-4" />
                </div>
              </div>
              <p className="text-2xl font-bold text-foreground">{stat.value}</p>
            </div>
          ))}
        </motion.div>

        <motion.div variants={item}>
          <h2 className="text-xl font-display font-semibold text-foreground mb-4">Pedidos Recentes</h2>
          {isLoading ? (
            <p className="text-muted-foreground">Carregando...</p>
          ) : orders.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">Nenhum pedido ainda 🏖️</p>
          ) : (
            <div className="space-y-3">
              {orders.slice(0, 5).map((order) => (
                <div key={order.id} className="glass rounded-xl p-4 flex items-center justify-between hover:shadow-md transition-shadow">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center font-bold text-primary text-sm">
                      #{order.order_number}
                    </div>
                    <div>
                      <p className="font-medium text-foreground">{order.table_name}</p>
                      <p className="text-sm text-muted-foreground">
                        {order.order_items?.map((i) => i.menu_items?.name).filter(Boolean).join(", ")}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-semibold text-foreground">R$ {Number(order.total).toFixed(2)}</span>
                    <span className={cn("px-3 py-1 rounded-full text-xs font-medium", statusConfig[order.status]?.color)}>
                      {statusConfig[order.status]?.label}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </motion.div>

        {/* Sales Report */}
        <motion.div variants={item}>
          <SalesReport />
        </motion.div>

        {/* Lucratividade e CMV: só dono e gerente */}
        {isAdmin && (
          <motion.div variants={item}>
            <WaiterReport />
          </motion.div>
        )}
        {isAdmin && (
          <motion.div variants={item}>
            <FeatureGate feature="stock"><ProfitabilityReport /></FeatureGate>
          </motion.div>
        )}

        {/* QR Code Card */}
        <motion.div variants={item} className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-display font-semibold text-foreground">QR Code do Cardápio</h2>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  navigator.clipboard.writeText(menuUrl);
                  toast.success("Link copiado!");
                }}
                className="gap-1"
              >
                <Copy className="h-3.5 w-3.5" /> Copiar Link
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.open(menuUrl, "_blank")}
                className="gap-1"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Abrir
              </Button>
            </div>
          </div>
          <div className="flex items-center gap-6">
            <button
              onClick={() => setQrOpen(true)}
              className="bg-white p-4 rounded-xl shadow-sm hover:shadow-md transition cursor-pointer"
            >
              <QRCodeSVG value={menuUrl} size={120} />
            </button>
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                Compartilhe este QR Code com seus clientes para acessar o cardápio digital.
              </p>
              <p className="text-xs text-muted-foreground font-mono bg-muted px-3 py-1.5 rounded-lg break-all">
                {menuUrl}
              </p>
              <Button size="sm" onClick={() => setQrOpen(true)} className="gap-1">
                <QrCode className="h-3.5 w-3.5" /> Ampliar QR Code
              </Button>
            </div>
          </div>
        </motion.div>
      </motion.div>

      {/* QR Code fullsize dialog */}
      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent className="sm:max-w-sm flex flex-col items-center">
          <DialogHeader>
            <DialogTitle className="text-center">QR Code - Cardápio Digital</DialogTitle>
          </DialogHeader>
          <div className="bg-white p-6 rounded-2xl">
            <QRCodeSVG value={menuUrl} size={280} />
          </div>
          <p className="text-xs text-muted-foreground text-center">Escaneie para acessar o cardápio 🏖️</p>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
