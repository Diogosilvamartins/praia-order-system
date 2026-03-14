import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useCashSession } from "@/hooks/use-cash-session";
import { toast } from "sonner";
import { DollarSign, Lock, Unlock, ArrowDownCircle, ArrowUpCircle } from "lucide-react";

const paymentLabels: Record<string, string> = {
  dinheiro: "💵 Dinheiro",
  pix: "📱 Pix",
  credito: "💳 Crédito",
  debito: "💳 Débito",
};

export function CashSessionControl() {
  const {
    activeSession,
    sessionLoading,
    movements,
    openSession,
    closeSession,
    addMovement,
    expectedAmount,
    totalSales,
    salesByMethod,
  } = useCashSession();

  const [openAmount, setOpenAmount] = useState("");
  const [closeAmount, setCloseAmount] = useState("");
  const [closeNotes, setCloseNotes] = useState("");
  const [movType, setMovType] = useState<"withdrawal" | "deposit">("withdrawal");
  const [movAmount, setMovAmount] = useState("");
  const [movDesc, setMovDesc] = useState("");
  const [openDialog, setOpenDialog] = useState(false);
  const [closeDialog, setCloseDialog] = useState(false);
  const [movDialog, setMovDialog] = useState(false);

  if (sessionLoading) return null;

  const handleOpen = async () => {
    try {
      await openSession.mutateAsync(Number(openAmount) || 0);
      toast.success("Caixa aberto!");
      setOpenDialog(false);
      setOpenAmount("");
    } catch {
      toast.error("Erro ao abrir caixa");
    }
  };

  const handleClose = async () => {
    try {
      await closeSession.mutateAsync({
        closingAmount: Number(closeAmount) || 0,
        notes: closeNotes || undefined,
      });
      toast.success("Caixa fechado!");
      setCloseDialog(false);
      setCloseAmount("");
      setCloseNotes("");
    } catch {
      toast.error("Erro ao fechar caixa");
    }
  };

  const handleMovement = async () => {
    const amt = Number(movAmount);
    if (!amt || amt <= 0) {
      toast.error("Informe um valor válido");
      return;
    }
    try {
      await addMovement.mutateAsync({
        type: movType,
        amount: amt,
        payment_method: "dinheiro",
        description: movDesc || (movType === "withdrawal" ? "Sangria" : "Suprimento"),
      });
      toast.success(movType === "withdrawal" ? "Sangria registrada" : "Suprimento registrado");
      setMovDialog(false);
      setMovAmount("");
      setMovDesc("");
    } catch {
      toast.error("Erro ao registrar movimentação");
    }
  };

  if (!activeSession) {
    return (
      <div className="glass rounded-2xl p-8 text-center space-y-4">
        <Lock className="h-12 w-12 text-muted-foreground mx-auto" />
        <h2 className="text-xl font-semibold text-foreground">Caixa Fechado</h2>
        <p className="text-muted-foreground">Abra o caixa para começar a vender.</p>
        <Dialog open={openDialog} onOpenChange={setOpenDialog}>
          <DialogTrigger asChild>
            <Button size="lg" className="gap-2">
              <Unlock className="h-4 w-4" /> Abrir Caixa
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Abrir Caixa</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Valor de Abertura (R$)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={openAmount}
                  onChange={(e) => setOpenAmount(e.target.value)}
                  placeholder="0,00"
                />
              </div>
              <Button onClick={handleOpen} disabled={openSession.isPending} className="w-full">
                {openSession.isPending ? "Abrindo..." : "Abrir Caixa"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  const diff = Number(closeAmount || 0) - expectedAmount;

  return (
    <div className="space-y-4">
      {/* Summary bar */}
      <div className="glass rounded-xl p-4 flex flex-wrap gap-6 items-center justify-between">
        <div className="flex items-center gap-2">
          <DollarSign className="h-5 w-5 text-primary" />
          <div>
            <p className="text-xs text-muted-foreground">Vendas</p>
            <p className="font-bold text-foreground">R$ {totalSales.toFixed(2)}</p>
          </div>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Esperado em Caixa</p>
          <p className="font-bold text-foreground">R$ {expectedAmount.toFixed(2)}</p>
        </div>
        <div className="flex flex-wrap gap-3 text-xs">
          {Object.entries(salesByMethod).map(([method, total]) => (
            <span key={method} className="px-2 py-1 rounded-full bg-secondary text-secondary-foreground">
              {paymentLabels[method] || method}: R$ {total.toFixed(2)}
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <Dialog open={movDialog} onOpenChange={setMovDialog}>
            <DialogTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                className="gap-1"
                onClick={() => setMovType("withdrawal")}
              >
                <ArrowUpCircle className="h-3.5 w-3.5" /> Sangria
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-sm">
              <DialogHeader>
                <DialogTitle>{movType === "withdrawal" ? "Sangria" : "Suprimento"}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="flex gap-2">
                  <Button
                    variant={movType === "withdrawal" ? "default" : "outline"}
                    size="sm"
                    onClick={() => setMovType("withdrawal")}
                  >
                    Sangria
                  </Button>
                  <Button
                    variant={movType === "deposit" ? "default" : "outline"}
                    size="sm"
                    onClick={() => setMovType("deposit")}
                  >
                    Suprimento
                  </Button>
                </div>
                <div className="space-y-2">
                  <Label>Valor (R$)</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={movAmount}
                    onChange={(e) => setMovAmount(e.target.value)}
                    placeholder="0,00"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Descrição</Label>
                  <Input
                    value={movDesc}
                    onChange={(e) => setMovDesc(e.target.value)}
                    placeholder="Opcional"
                  />
                </div>
                <Button onClick={handleMovement} disabled={addMovement.isPending} className="w-full">
                  Registrar
                </Button>
              </div>
            </DialogContent>
          </Dialog>

          <Dialog open={closeDialog} onOpenChange={setCloseDialog}>
            <DialogTrigger asChild>
              <Button size="sm" variant="destructive" className="gap-1">
                <Lock className="h-3.5 w-3.5" /> Fechar Caixa
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-sm">
              <DialogHeader>
                <DialogTitle>Fechar Caixa</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="p-3 rounded-lg bg-secondary text-sm space-y-1">
                  <p>Abertura: <strong>R$ {Number(activeSession.opening_amount).toFixed(2)}</strong></p>
                  <p>Vendas (dinheiro): <strong>R$ {(salesByMethod["dinheiro"] || 0).toFixed(2)}</strong></p>
                  <p>Esperado: <strong>R$ {expectedAmount.toFixed(2)}</strong></p>
                </div>
                <div className="space-y-2">
                  <Label>Valor Contado (R$)</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={closeAmount}
                    onChange={(e) => setCloseAmount(e.target.value)}
                    placeholder="0,00"
                  />
                  {closeAmount && (
                    <p className={`text-xs font-medium ${diff >= 0 ? "text-primary" : "text-destructive"}`}>
                      Diferença: R$ {diff.toFixed(2)}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label>Observações</Label>
                  <Textarea
                    value={closeNotes}
                    onChange={(e) => setCloseNotes(e.target.value)}
                    placeholder="Opcional"
                  />
                </div>
                <Button
                  onClick={handleClose}
                  variant="destructive"
                  disabled={closeSession.isPending}
                  className="w-full"
                >
                  {closeSession.isPending ? "Fechando..." : "Confirmar Fechamento"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Recent movements */}
      {movements.length > 0 && (
        <div className="glass rounded-xl p-4">
          <h3 className="text-sm font-semibold text-foreground mb-3">Movimentações Recentes</h3>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {movements.slice(0, 10).map((m) => (
              <div key={m.id} className="flex justify-between text-sm">
                <span className="text-muted-foreground">
                  {m.type === "sale" ? "🛒 Venda" : m.type === "withdrawal" ? "🔴 Sangria" : "🟢 Suprimento"}
                  {m.description ? ` — ${m.description}` : ""}
                </span>
                <span className={m.type === "withdrawal" ? "text-destructive" : "text-foreground"}>
                  {m.type === "withdrawal" ? "-" : "+"}R$ {Number(m.amount).toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
