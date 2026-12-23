import { useState, useEffect, useCallback, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { publicOrigin } from "@/lib/public-url";
import { motion } from "framer-motion";
import { AppLayout } from "@/components/AppLayout";
import CloseTableDialog from "@/components/garcom/CloseTableDialog";
import WaitlistPanel from "@/components/waitlist/WaitlistPanel";
import { useTables, DbTable } from "@/hooks/use-tables";
import { useOrders } from "@/hooks/use-orders";
import { useUserRoles } from "@/hooks/useUserRoles";
import { useAppSettings } from "@/hooks/use-app-settings";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  Plus,
  Users,
  Pencil,
  Trash2,
  UtensilsCrossed,
  Clock,
  CheckCircle2,
  Receipt,
  QrCode,
  Printer,
  UserCheck,
  LogOut,
  ClipboardList,
  ShoppingCart,
  Bell,
} from "lucide-react";

const statusConfig: Record<string, { label: string; color: string; icon: any }> = {
  free: { label: "Livre", color: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30", icon: CheckCircle2 },
  occupied: { label: "Ocupada", color: "bg-primary/15 text-primary border-primary/30", icon: UtensilsCrossed },
  reserved: { label: "Reservada", color: "bg-amber-500/15 text-amber-700 border-amber-500/30", icon: Clock },
  bill_requested: { label: "Conta", color: "bg-destructive/15 text-destructive border-destructive/30", icon: Receipt },
};

export default function Mesas() {
  const navigate = useNavigate();
  const { tables, isLoading, createTable, updateTable, deleteTable } = useTables();
  const { orders, updateOrderStatus } = useOrders();
  const { isAdmin } = useUserRoles();
  const { tenantId } = useTenant();
  const { getSetting } = useAppSettings();

  const [createOpen, setCreateOpen] = useState(false);
  const [editTable, setEditTable] = useState<DbTable | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DbTable | null>(null);
  const [newName, setNewName] = useState("");
  const [newCapacity, setNewCapacity] = useState("4");
  const [editName, setEditName] = useState("");
  const [editCapacity, setEditCapacity] = useState("");
  const [editWaiterId, setEditWaiterId] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [bulkCount, setBulkCount] = useState("");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [qrTable, setQrTable] = useState<DbTable | null>(null);
  const [closeDialogTable, setCloseDialogTable] = useState<DbTable | null>(null);
  const [closingTableId, setClosingTableId] = useState<string | null>(null);

  // Load waiters for assignment
  type WaiterProfile = { id: string; full_name: string };
  const [waiters, setWaiters] = useState<WaiterProfile[]>([]);
  const waiterCallMode = getSetting("waiter_call_mode") || "broadcast";

  useEffect(() => {
    if (waiterCallMode !== "assigned") return;
    (async () => {
      const { data: roles } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "garcom");
      if (!roles || roles.length === 0) { setWaiters([]); return; }
      const ids = roles.map((r) => r.user_id);
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", ids);
      if (profiles) setWaiters(profiles);
    })();
  }, [waiterCallMode]);

  // Waiter calls for blinking
  type WaiterCallInfo = { id: string; table_name: string };
  const [waiterCalls, setWaiterCalls] = useState<WaiterCallInfo[]>([]);

  const loadWaiterCalls = useCallback(async () => {
    let query = supabase
      .from("waiter_calls")
      .select("id, table_name")
      .eq("status", "pending");
    if (tenantId) query = query.eq("tenant_id", tenantId);
    const { data } = await query;
    if (data) setWaiterCalls(data);
  }, [tenantId]);

  useEffect(() => {
    loadWaiterCalls();
    const channel = supabase
      .channel("mesas-waiter-calls")
      .on("postgres_changes", { event: "*", schema: "public", table: "waiter_calls" }, () => {
        loadWaiterCalls();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadWaiterCalls]);

  const tablesWithCalls = new Set(waiterCalls.map((c) => c.table_name));

  const dismissCallByTable = async (tableName: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const call = waiterCalls.find((c) => c.table_name === tableName);
    if (call) {
      await supabase
        .from("waiter_calls")
        .update({ status: "resolved", resolved_at: new Date().toISOString() })
        .eq("id", call.id);
      setWaiterCalls((prev) => prev.filter((c) => c.id !== call.id));
      toast.success("Chamado atendido ✅");
    }
  };

  const normalizeTableLabel = useCallback((value: string) => {
    return (value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, "");
  }, []);

  const doesOrderBelongToTable = useCallback(
    (
      order: { id: string; table_name: string },
      table: { id: string; name: string; current_order_id: string | null }
    ) => {
      if (order.table_name === table.name) return true;
      if (table.current_order_id && table.current_order_id === order.id) return true;

      const normalizedOrder = normalizeTableLabel(order.table_name);
      const normalizedTable = normalizeTableLabel(table.name);
      if (normalizedOrder.length > 0 && normalizedOrder === normalizedTable) return true;

      const orderDigits = (order.table_name || "").replace(/\D/g, "");
      const tableDigits = (table.name || "").replace(/\D/g, "");
      return orderDigits.length > 0 && orderDigits === tableDigits;
    },
    [normalizeTableLabel]
  );

  const activeOrders = orders.filter((o) => o.status !== "entregue" && o.status !== "cancelado");
  const billableOrders = orders.filter((o) => o.status !== "entregue" && o.status !== "cancelado");

  const ordersById = useMemo(() => {
    const map = new Map<string, (typeof orders)[number]>();
    orders.forEach((order) => map.set(order.id, order));
    return map;
  }, [orders]);

  const handleOpenCloseDialog = (table: DbTable) => {
    const billableOrder = table.current_order_id
      ? billableOrders.find((o) => o.id === table.current_order_id) ??
        billableOrders.find((o) => doesOrderBelongToTable(o, table))
      : billableOrders.find((o) => doesOrderBelongToTable(o, table));

    if (!billableOrder) {
      toast.error("Nenhum pedido ativo para esta mesa");
      return;
    }

    setCloseDialogTable({ ...table, current_order_id: billableOrder.id });
  };

  const handleConfirmClose = async () => {
    if (!closeDialogTable?.current_order_id) return;
    setClosingTableId(closeDialogTable.id);
    try {
      await updateOrderStatus.mutateAsync({
        orderId: closeDialogTable.current_order_id,
        status: "entregue",
      });

      await updateTable.mutateAsync({
        id: closeDialogTable.id,
        status: "free",
        current_order_id: null,
        assigned_waiter_id: null,
      });

      toast.success(`${closeDialogTable.name} encerrada! ✅`);
      setCloseDialogTable(null);
    } catch {
      toast.error("Erro ao encerrar mesa");
    } finally {
      setClosingTableId(null);
    }
  };

  const filteredTables = filter === "all" ? tables : tables.filter((t) => t.status === filter);

  const counts = {
    all: tables.length,
    free: tables.filter((t) => t.status === "free").length,
    occupied: tables.filter((t) => t.status === "occupied").length,
    reserved: tables.filter((t) => t.status === "reserved").length,
    bill_requested: tables.filter((t) => t.status === "bill_requested").length,
  };

  const goToOrders = (event?: React.MouseEvent | React.KeyboardEvent) => {
    event?.preventDefault();
    event?.stopPropagation();
    navigate("/pedidos");
  };

  const handleCreate = async () => {
    if (!newName.trim()) { toast.error("Informe o nome da mesa"); return; }
    try {
      await createTable.mutateAsync({ name: newName.trim(), capacity: Number(newCapacity) || 4 });
      toast.success("Mesa criada!");
      setCreateOpen(false);
      setNewName("");
      setNewCapacity("4");
    } catch { toast.error("Erro ao criar mesa"); }
  };

  const handleBulkCreate = async () => {
    const count = Number(bulkCount);
    if (!count || count < 1 || count > 100) { toast.error("Informe entre 1 e 100"); return; }
    const startNum = tables.length + 1;
    try {
      for (let i = 0; i < count; i++) {
        await createTable.mutateAsync({ name: `Mesa ${startNum + i}`, capacity: 4 });
      }
      toast.success(`${count} mesas criadas!`);
      setBulkOpen(false);
      setBulkCount("");
    } catch { toast.error("Erro ao criar mesas"); }
  };

  const handleEdit = async () => {
    if (!editTable || !editName.trim()) return;
    try {
      await updateTable.mutateAsync({
        id: editTable.id,
        name: editName.trim(),
        capacity: Number(editCapacity) || 4,
        assigned_waiter_id: editWaiterId || null,
      });
      toast.success("Mesa atualizada!");
      setEditTable(null);
    } catch { toast.error("Erro ao atualizar"); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteTable.mutateAsync(deleteTarget.id);
      toast.success("Mesa excluída!");
      setDeleteTarget(null);
    } catch { toast.error("Erro ao excluir"); }
  };

  const handleStatusChange = async (table: DbTable, newStatus: string) => {
    try {
      await updateTable.mutateAsync({ id: table.id, status: newStatus });
    } catch { toast.error("Erro ao atualizar status"); }
  };

  if (isLoading) {
    return (
      <AppLayout>
        <p className="text-muted-foreground">Carregando...</p>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-3xl font-display font-bold text-foreground">Mesas</h1>
            <p className="text-muted-foreground mt-1">Controle visual do salão 🪑</p>
          </div>
          {isAdmin && (
            <div className="flex gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  const printWindow = window.open("", "_blank", "width=800,height=900");
                  if (!printWindow) return;
                  const origin = publicOrigin();
                  const qrCards = tables.map((t) => {
                    const url = `${origin}/mesa/${t.qr_token}`;
                    const fontSize = t.name.length > 6 ? 9 : t.name.length > 4 ? 11 : 14;
                    const svgData = encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40'><rect width='40' height='40' rx='6' fill='white'/><rect x='1' y='1' width='38' height='38' rx='5' fill='white' stroke='%23333' stroke-width='1.5'/><text x='50%25' y='54%25' dominant-baseline='central' text-anchor='middle' font-family='Arial,sans-serif' font-weight='bold' font-size='${fontSize}' fill='%23333'>${t.name}</text></svg>`);
                    return `<div style="break-inside:avoid;display:flex;flex-direction:column;align-items:center;padding:16px;border:1px dashed #ccc;border-radius:8px;">
                      <h3 style="margin:0 0 8px;font-size:18px;font-weight:bold;">${t.name}</h3>
                      <div id="qr-${t.id}"></div>
                      <p style="margin:8px 0 0;font-size:10px;color:#888;">Escaneie para fazer seu pedido</p>
                    </div>`;
                  }).join("");
                  printWindow.document.write(`<html><head>
                    <title>QR Codes - Todas as Mesas</title>
                    <script src="https://cdn.jsdelivr.net/npm/qrcode@1.5.4/build/qrcode.min.js"><\/script>
                    </head><body style="margin:20px;font-family:Arial,sans-serif;">
                    <h1 style="text-align:center;margin-bottom:20px;">🏖️ BeachServe - QR Codes</h1>
                    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px;">${qrCards}</div>
                    <script>
                      ${JSON.stringify(tables.map(t => ({id: t.id, name: t.name})))}.forEach(function(t) {
                        var el = document.getElementById('qr-' + t.id);
                        if (el) QRCode.toCanvas(el.appendChild(document.createElement('canvas')), '${origin}/mesa/' + t.qr_token, {width:150,margin:2,errorCorrectionLevel:'H'});
                      });
                      setTimeout(function(){ window.print(); }, 800);
                    <\/script>
                  </body></html>`);
                  printWindow.document.close();
                }}
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimir Todos QR
              </Button>
              <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-1">
                    <Plus className="h-3.5 w-3.5" /> Criar Várias
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-xs">
                  <DialogHeader><DialogTitle>Criar Mesas em Lote</DialogTitle></DialogHeader>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>Quantidade</Label>
                      <Input type="number" min="1" max="100" value={bulkCount} onChange={(e) => setBulkCount(e.target.value)} placeholder="Ex: 30" />
                    </div>
                    <Button onClick={handleBulkCreate} disabled={createTable.isPending} className="w-full">Criar</Button>
                  </div>
                </DialogContent>
              </Dialog>
              <Dialog open={createOpen} onOpenChange={setCreateOpen}>
                <DialogTrigger asChild>
                  <Button className="gap-2"><Plus className="h-4 w-4" /> Nova Mesa</Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-xs">
                  <DialogHeader><DialogTitle>Nova Mesa</DialogTitle></DialogHeader>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>Nome</Label>
                      <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ex: Mesa 1" maxLength={50} />
                    </div>
                    <div className="space-y-2">
                      <Label>Capacidade</Label>
                      <Input type="number" min="1" max="50" value={newCapacity} onChange={(e) => setNewCapacity(e.target.value)} />
                    </div>
                    <Button onClick={handleCreate} disabled={createTable.isPending} className="w-full">Criar Mesa</Button>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          )}
        </div>

        <WaitlistPanel />

        {/* Status filter chips */}
        <div className="flex gap-2 flex-wrap">
          {[
            { key: "all", label: "Todas" },
            { key: "free", label: "🟢 Livres" },
            { key: "occupied", label: "🔵 Ocupadas" },
            { key: "reserved", label: "🟡 Reservadas" },
            { key: "bill_requested", label: "🔴 Conta" },
          ].map((f) => (
            <Button
              key={f.key}
              size="sm"
              variant={filter === f.key ? "default" : "outline"}
              onClick={() => setFilter(f.key)}
              className="gap-1.5"
            >
              {f.label}
              <Badge variant="secondary" className="ml-1 text-xs h-5 min-w-5 flex items-center justify-center">
                {counts[f.key as keyof typeof counts]}
              </Badge>
            </Button>
          ))}
        </div>

        {/* Tables grid */}
        {filteredTables.length === 0 ? (
          <div className="text-center py-20 text-muted-foreground">
            {tables.length === 0 ? "Nenhuma mesa cadastrada. Comece criando!" : "Nenhuma mesa com este filtro."}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
            {filteredTables.map((table) => {
              const sc = statusConfig[table.status] || statusConfig.free;
              const StatusIcon = sc.icon;
              const tableActiveOrders = activeOrders.filter((o) =>
                doesOrderBelongToTable(o, table)
              );
              const allItems = tableActiveOrders.flatMap((o) =>
                (o.order_items || []).map((oi) => ({
                  id: oi.id,
                  qty: oi.quantity,
                  name: oi.menu_items?.name || "Item",
                  isReady: o.status === "pronto",
                }))
              );
              const hasCall = tablesWithCalls.has(table.name);

              return (
                <motion.div
                  key={table.id}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className={cn(
                    "relative rounded-2xl border-2 p-3 transition-all hover:shadow-lg",
                    hasCall
                      ? "border-destructive bg-destructive/10 animate-pulse shadow-[0_0_20px_rgba(239,68,68,0.4)]"
                      : sc.color
                  )}
                >
                  {/* Call indicator */}
                  {hasCall && (
                    <button
                      type="button"
                      onClick={(e) => dismissCallByTable(table.name, e)}
                      className="absolute top-2 left-2 bg-destructive text-destructive-foreground rounded-full p-2 shadow-lg z-20 animate-bounce cursor-pointer"
                    >
                      <Bell className="h-4 w-4" />
                    </button>
                  )}
                  {/* Status indicator dot */}
                  <div className="absolute top-2 right-2">
                    <StatusIcon className="h-4 w-4" />
                  </div>

                  {/* Table info */}
                  <div className="text-center space-y-1 mb-3">
                    <h3 className="font-bold text-lg">{table.name}</h3>
                    <div className="flex items-center justify-center gap-1 text-xs opacity-70">
                      <Users className="h-3 w-3" />
                      {table.capacity}
                    </div>
                    <p className="text-xs font-medium">{sc.label}</p>

                    {allItems.length > 0 && (
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={(e) => goToOrders(e)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") goToOrders(e);
                        }}
                        className="mt-2 max-h-16 overflow-y-auto text-left scrollbar-thin bg-background/50 rounded-lg p-1 cursor-pointer hover:bg-background/80 transition-colors"
                      >
                        {allItems.map((item) => (
                          <p
                            key={item.id}
                            className={cn(
                              "text-[10px] truncate leading-tight",
                              item.isReady
                                ? "text-destructive font-semibold animate-pulse"
                                : "text-muted-foreground"
                            )}
                          >
                            {item.qty}x {item.name}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 5 action icons - grid layout */}
                  <div className="grid grid-cols-5 gap-0">
                    <button
                      className={cn(
                        "flex items-center justify-center p-1.5 rounded-lg transition-colors",
                        table.status === "occupied"
                          ? "opacity-40 cursor-not-allowed"
                          : "hover:bg-primary/10 cursor-pointer"
                      )}
                      onClick={(e) => { e.stopPropagation(); if (table.status !== "occupied") handleStatusChange(table, "occupied"); }}
                      title="Ocupar"
                    >
                      <UserCheck className="h-4 w-4" />
                    </button>
                    <button
                      className={cn(
                        "flex items-center justify-center p-1.5 rounded-lg transition-colors",
                        table.status === "free"
                          ? "opacity-40 cursor-not-allowed"
                          : "hover:bg-primary/10 cursor-pointer"
                      )}
                      onClick={(e) => { e.stopPropagation(); if (table.status !== "free") handleStatusChange(table, "free"); }}
                      title="Liberar"
                    >
                      <LogOut className="h-4 w-4" />
                    </button>
                    <button
                      className="flex items-center justify-center p-1.5 rounded-lg transition-colors hover:bg-primary/10 cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenCloseDialog(table);
                      }}
                      title="Cobrar"
                    >
                      <Receipt className="h-4 w-4" />
                    </button>
                    <button
                      className="flex items-center justify-center p-1.5 rounded-lg transition-colors hover:bg-primary/10 cursor-pointer"
                      onClick={(e) => { e.stopPropagation(); navigate("/cardapio"); }}
                      title="Cardápio"
                    >
                      <ClipboardList className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className="flex items-center justify-center p-1.5 rounded-lg transition-colors hover:bg-primary/10 cursor-pointer"
                      onClick={(e) => goToOrders(e)}
                      title="Pedidos"
                    >
                      <ShoppingCart className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Admin actions */}
                  {isAdmin && (
                    <div className="grid grid-cols-3 gap-0 mt-2 pt-2 border-t border-border/50">
                      <button
                        className="flex items-center justify-center p-1.5 rounded-lg hover:bg-secondary/80 transition-colors"
                        onClick={(e) => { e.stopPropagation(); setQrTable(table); }}
                        title="QR Code"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                      </button>
                      <button
                        className="flex items-center justify-center p-1.5 rounded-lg hover:bg-secondary/80 transition-colors"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditTable(table);
                          setEditName(table.name);
                          setEditCapacity(String(table.capacity));
                          setEditWaiterId(table.assigned_waiter_id || null);
                        }}
                        title="Editar"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        className="flex items-center justify-center p-1.5 rounded-lg hover:bg-destructive/10 transition-colors text-destructive"
                        onClick={(e) => { e.stopPropagation(); setDeleteTarget(table); }}
                        title="Excluir"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </motion.div>
              );
            })}
          </div>
        )}
      </motion.div>

      {closeDialogTable && (
        <CloseTableDialog
          table={closeDialogTable}
          order={
            closeDialogTable.current_order_id
              ? ordersById.get(closeDialogTable.current_order_id)
              : undefined
          }
          onClose={() => setCloseDialogTable(null)}
          onConfirm={handleConfirmClose}
          loading={closingTableId === closeDialogTable.id}
        />
      )}

      {/* Edit Dialog */}
      {editTable && (
        <Dialog open={!!editTable} onOpenChange={(v) => !v && setEditTable(null)}>
          <DialogContent className="sm:max-w-xs">
            <DialogHeader><DialogTitle>Editar Mesa</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Nome</Label>
                <Input value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={50} />
              </div>
              <div className="space-y-2">
                <Label>Capacidade</Label>
                <Input type="number" min="1" max="50" value={editCapacity} onChange={(e) => setEditCapacity(e.target.value)} />
              </div>
              {waiterCallMode === "assigned" && (
                <div className="space-y-2">
                  <Label>Garçom Responsável</Label>
                  <select
                    value={editWaiterId || ""}
                    onChange={(e) => setEditWaiterId(e.target.value || null)}
                    className="w-full px-3 py-2 rounded-xl bg-background border border-border text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    <option value="">Nenhum (broadcast)</option>
                    {waiters.map((w) => (
                      <option key={w.id} value={w.id}>{w.full_name || "Sem nome"}</option>
                    ))}
                  </select>
                  <p className="text-xs text-muted-foreground">Se nenhum for atribuído, o chamado vai para todos.</p>
                </div>
              )}
              <Button onClick={handleEdit} disabled={updateTable.isPending} className="w-full">
                {updateTable.isPending ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Delete Dialog */}
      {deleteTarget && (
        <AlertDialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir Mesa</AlertDialogTitle>
              <AlertDialogDescription>
                Tem certeza que deseja excluir <strong>{deleteTarget.name}</strong>?
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancelar</Button>
              <Button variant="destructive" onClick={handleDelete} disabled={deleteTable.isPending}>
                {deleteTable.isPending ? "Excluindo..." : "Excluir"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      {/* QR Code Dialog */}
      {qrTable && (
        <Dialog open={!!qrTable} onOpenChange={(v) => !v && setQrTable(null)}>
          <DialogContent className="sm:max-w-xs">
            <DialogHeader><DialogTitle>QR Code - {qrTable.name}</DialogTitle></DialogHeader>
            <div className="flex flex-col items-center gap-4 py-4">
              <Link
                id="qr-print-area"
                to={`/mesa/${qrTable.qr_token}`}
                aria-label={`Abrir módulo do cliente - ${qrTable.name}`}
                className="relative rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <QRCodeSVG
                  value={`${publicOrigin()}/mesa/${qrTable.qr_token}`}
                  size={200}
                  level="H"
                  includeMargin
                  imageSettings={{
                    src: "data:image/svg+xml," + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40'><rect width='40' height='40' rx='6' fill='white'/><rect x='1' y='1' width='38' height='38' rx='5' fill='white' stroke='%23333' stroke-width='1.5'/><text x='50%' y='54%' dominant-baseline='central' text-anchor='middle' font-family='Arial,sans-serif' font-weight='bold' font-size='${qrTable.name.length > 6 ? 9 : qrTable.name.length > 4 ? 11 : 14}' fill='%23333'>${qrTable.name}</text></svg>`),
                    x: undefined,
                    y: undefined,
                    height: 40,
                    width: 40,
                    excavate: true,
                  }}
                />
              </Link>
              <p className="text-sm text-muted-foreground text-center">
                Toque no QR Code para abrir o módulo do cliente.
              </p>
              <p className="text-xs text-muted-foreground text-center break-all">
                {publicOrigin()}/mesa/{qrTable.qr_token}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard.writeText(`${publicOrigin()}/mesa/${qrTable.qr_token}`);
                    toast.success("Link copiado!");
                  }}
                >
                  Copiar Link
                </Button>
                <Button
                  size="sm"
                  className="gap-1.5"
                  onClick={() => {
                    const printWindow = window.open("", "_blank", "width=400,height=500");
                    if (!printWindow) return;
                    const qrSvg = document.querySelector("#qr-print-area svg");
                    if (!qrSvg) return;
                    printWindow.document.write(`
                      <html>
                        <head><title>QR Code - ${qrTable.name}</title></head>
                        <body style="margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;font-family:Arial,sans-serif;">
                          <h2 style="margin:0 0 8px;font-size:24px;">🏖️ BeachServe</h2>
                          <h1 style="margin:0 0 16px;font-size:32px;">${qrTable.name}</h1>
                          ${qrSvg.outerHTML}
                          <p style="margin:16px 0 4px;font-size:14px;color:#666;">Escaneie para ver o cardápio</p>
                          <p style="margin:0;font-size:11px;color:#999;">e fazer seu pedido</p>
                        </body>
                      </html>
                    `);
                    printWindow.document.close();
                    printWindow.focus();
                    printWindow.print();
                  }}
                >
                  <Printer className="h-4 w-4" />
                  Imprimir
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </AppLayout>
  );
}
