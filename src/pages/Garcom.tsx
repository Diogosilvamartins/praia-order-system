import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useTables } from "@/hooks/use-tables";
import { useMenuItems, DbMenuItem } from "@/hooks/use-menu-items";
import { useOrders, DbOrder } from "@/hooks/use-orders";
import { useAppSettings } from "@/hooks/use-app-settings";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import CloseTableDialog from "@/components/garcom/CloseTableDialog";
import BillReview from "@/components/garcom/BillReview";
import CashRequests from "@/components/garcom/CashRequests";
import BillShares from "@/components/garcom/BillShares";
import OrderCancellationAlerts from "@/components/garcom/OrderCancellationAlerts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Armchair,
  Search,
  Plus,
  Minus,
  Trash2,
  Send,
  ArrowLeft,
  LogOut,
  ShoppingCart,
  Waves,
  LogIn,
  Receipt,
  Bell,
  Check,
  UtensilsCrossed,
  UserCheck,
  ClipboardList,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isTableInService } from "@/lib/table-order";

type CartItem = {
  menuItem: DbMenuItem;
  quantity: number;
  notes?: string;
};

type Screen = "tables" | "table-detail" | "order";

export default function Garcom() {
  const { user, signOut } = useAuth();
  const { tables, updateTable } = useTables();
  const { tenantId, activeTenant } = useTenant();
  const { menuItems, categoryLabels } = useMenuItems();
  const { addOrder, updateOrderStatus, orders } = useOrders({ muted: true });
  const { getSetting } = useAppSettings();

  const [screen, setScreen] = useState<Screen>("tables");
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("todos");
  const [sending, setSending] = useState(false);
  const [closingTableId, setClosingTableId] = useState<string | null>(null);
  const [closeDialogTable, setCloseDialogTable] = useState<typeof tables[0] | null>(null);
  const [showOrders, setShowOrders] = useState(false);

  // Ready orders tracking — single mechanism via orders state
  const knownReadyOrderIds = useRef<Set<string>>(new Set());
  const isInitialReadyLoad = useRef(true);
  const [readyAlerts, setReadyAlerts] = useState<{ orderId: string; tableName: string; orderNumber: number }[]>([]);

  const normalizeTableLabel = useCallback((value: string) => {
    return value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, "");
  }, []);

  const doesOrderBelongToTable = useCallback(
    (order: Pick<DbOrder, "id" | "table_name">, table: { name: string; current_order_id: string | null }) => {
      if (order.table_name === table.name) return true;
      if (table.current_order_id && table.current_order_id === order.id) return true;

      const normalizedOrder = normalizeTableLabel(order.table_name ?? "");
      const normalizedTable = normalizeTableLabel(table.name ?? "");
      if (normalizedOrder.length > 0 && normalizedOrder === normalizedTable) return true;

      const orderDigits = (order.table_name ?? "").replace(/\D/g, "");
      const tableDigits = (table.name ?? "").replace(/\D/g, "");
      return orderDigits.length > 0 && orderDigits === tableDigits;
    },
    [normalizeTableLabel]
  );

  const pushReadyAlert = useCallback((order: Pick<DbOrder, "id" | "table_name" | "order_number">) => {
    setReadyAlerts((prev) => {
      if (prev.some((alert) => alert.orderId === order.id)) return prev;
      return [...prev, { orderId: order.id, tableName: order.table_name, orderNumber: order.order_number }];
    });
  }, []);

  const isOrderBillable = useCallback((order: Pick<DbOrder, "status">) => {
    return order.status !== "cancelado" && order.status !== "entregue";
  }, []);

  // Waiter calls state
  type WaiterCall = { id: string; table_name: string; guest_name: string; created_at: string; assigned_waiter_id: string | null; reason: string };
  const [waiterCalls, setWaiterCalls] = useState<WaiterCall[]>([]);
  const waiterCallMode = getSetting("waiter_call_mode") || "broadcast";

  const loadWaiterCalls = useCallback(async () => {
    if (!user) return;
    let query = supabase
      .from("waiter_calls")
      .select("id, table_name, guest_name, created_at, assigned_waiter_id, reason")
      .eq("status", "pending")
      .order("created_at", { ascending: true });
    if (tenantId) query = query.eq("tenant_id", tenantId);

    if (waiterCallMode === "assigned") {
      query = query.or(`assigned_waiter_id.eq.${user.id},assigned_waiter_id.is.null`);
    }

    const { data } = await query;
    if (data) setWaiterCalls(data);
  }, [user, waiterCallMode, tenantId]);

  const playCallSound = useCallback(() => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const playTone = (freq: number, start: number, dur: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = freq;
        osc.type = "sine";
        gain.gain.setValueAtTime(0.3, ctx.currentTime + start);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + start + dur);
        osc.start(ctx.currentTime + start);
        osc.stop(ctx.currentTime + start + dur);
      };
      playTone(880, 0, 0.15);
      playTone(1100, 0.2, 0.15);
      playTone(880, 0.4, 0.15);
    } catch {}
  }, []);

  const playReadySound = useCallback(async () => {
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass) return;

      const ctx = new AudioContextClass();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }

      const playTone = (freq: number, start: number, dur: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = freq;
        osc.type = "sine";
        gain.gain.setValueAtTime(0.3, ctx.currentTime + start);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + start + dur);
        osc.start(ctx.currentTime + start);
        osc.stop(ctx.currentTime + start + dur);
      };

      // Success chime: ascending
      playTone(523, 0, 0.15);
      playTone(659, 0.15, 0.15);
      playTone(784, 0.3, 0.25);
    } catch (error) {
      console.warn("Falha ao tocar beep de pedido pronto do garçom", error);
    }
  }, []);

  // Track ready orders and show alerts — single bulletproof mechanism
  useEffect(() => {
    if (!user) return;

    // On initial load, just seed the known IDs without alerting
    if (isInitialReadyLoad.current) {
      knownReadyOrderIds.current = new Set(
        orders.filter((o) => o.status === "pronto").map((o) => o.id)
      );
      isInitialReadyLoad.current = false;
      return;
    }

    const readyOrders = orders.filter((o) => o.status === "pronto");
    const newReady = readyOrders.filter((o) => !knownReadyOrderIds.current.has(o.id));

    if (newReady.length > 0) {
      // Play sound immediately — don't await
      playReadySound();
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);

      newReady.forEach((order) => {
        toast.success(`🍽️ Pedido #${order.order_number} PRONTO! (${order.table_name})`, { duration: 10000 });
        pushReadyAlert(order);
      });
    }

    // Always update the known set
    knownReadyOrderIds.current = new Set(readyOrders.map((o) => o.id));
  }, [orders, user, playReadySound, pushReadyAlert]);

  useEffect(() => {
    if (!user) return;
    loadWaiterCalls();
    const channel = supabase
      .channel("garcom-waiter-calls")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "waiter_calls" }, () => {
        playCallSound();
        loadWaiterCalls();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "waiter_calls" }, () => {
        loadWaiterCalls();
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "waiter_calls" }, () => {
        loadWaiterCalls();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, loadWaiterCalls, playCallSound]);

  const handleDismissCall = async (callId: string) => {
    await supabase
      .from("waiter_calls")
      .update({ status: "resolved", resolved_at: new Date().toISOString() })
      .eq("id", callId);
    setWaiterCalls((prev) => prev.filter((c) => c.id !== callId));
    toast.success("Chamado atendido ✅");
  };

  const dismissCallByTable = async (tableName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const call = waiterCalls.find((c) => c.table_name === tableName);
    if (call) await handleDismissCall(call.id);
  };

  const dismissReadyAlert = (orderId: string) => {
    setReadyAlerts((prev) => prev.filter((a) => a.orderId !== orderId));
  };

  const selectedTable = tables.find((t) => t.id === selectedTableId);

  // Orders for selected table
  const tableOrders = useMemo(() => {
    if (!selectedTable) return [];
    return orders.filter(
      (o) => o.table_name === selectedTable.name && o.status !== "cancelado"
    );
  }, [orders, selectedTable]);

  const availableItems = useMemo(
    () => menuItems.filter((i) => i.available && i.category_active),
    [menuItems]
  );

  const categories = useMemo(() => {
    const cats = [...new Set(availableItems.map((i) => i.category))].sort();
    return ["todos", ...cats];
  }, [availableItems]);

  const filteredItems = useMemo(() => {
    let items = availableItems;
    if (selectedCategory !== "todos")
      items = items.filter((i) => i.category === selectedCategory);
    if (search.trim()) {
      const q = search.toLowerCase();
      items = items.filter((i) => i.name.toLowerCase().includes(q));
    }
    return items;
  }, [availableItems, selectedCategory, search]);

  const cartTotal = cart.reduce(
    (sum, c) => sum + c.menuItem.price * c.quantity,
    0
  );
  const cartCount = cart.reduce((sum, c) => sum + c.quantity, 0);

  const openTableDetail = (tableId: string) => {
    setSelectedTableId(tableId);
    setShowOrders(tables.find((table) => table.id === tableId)?.status === "bill_requested");
    setScreen("table-detail");
  };

  const openTableOrders = (tableId: string) => {
    setSelectedTableId(tableId);
    setShowOrders(true);
    setScreen("table-detail");
  };

  const handleOpenOrdersShortcut = (
    tableId: string,
    event?: React.MouseEvent | React.KeyboardEvent
  ) => {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    openTableOrders(tableId);
  };

  const addToCart = (item: DbMenuItem) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.menuItem.id === item.id);
      if (existing)
        return prev.map((c) =>
          c.menuItem.id === item.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      return [...prev, { menuItem: item, quantity: 1 }];
    });
  };

  const updateQuantity = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) =>
          c.menuItem.id === itemId ? { ...c, quantity: c.quantity + delta } : c
        )
        .filter((c) => c.quantity > 0)
    );
  };

  const updateNotes = (itemId: string, notes: string) => {
    setCart((prev) =>
      prev.map((c) => (c.menuItem.id === itemId ? { ...c, notes } : c))
    );
  };

  const handleAssignTable = async () => {
    if (!selectedTable || !user) return;
    try {
      await updateTable.mutateAsync({
        id: selectedTable.id,
        assigned_waiter_id: user.id,
        status: selectedTable.status === "free" ? "occupied" : selectedTable.status,
      });
      toast.success(`${selectedTable.name} atribuída a você! ✅`);
    } catch {
      toast.error("Erro ao atribuir mesa");
    }
  };

  const handleSendOrder = async () => {
    if (!selectedTable || cart.length === 0) return;
    setSending(true);
    try {
      const newOrder = await addOrder.mutateAsync({
        table_name: selectedTable.name,
        items: cart.map((c) => ({
          menu_item_id: c.menuItem.id,
          quantity: c.quantity,
          unit_price: c.menuItem.price,
          notes: c.notes,
        })),
        order_type: "mesa",
      });

      await updateTable.mutateAsync({
        id: selectedTable.id,
        status: "occupied",
        current_order_id: newOrder.id,
      });

      toast.success(`Pedido #${newOrder.order_number} enviado! ✅`);
      setCart([]);
      setScreen("table-detail");
    } catch {
      toast.error("Erro ao enviar pedido");
    } finally {
      setSending(false);
    }
  };

  const handleOpenCloseDialog = (table: typeof tables[0]) => {
    // Find billable orders for this table (by current_order_id or by name)
    const billableOrder = table.current_order_id
      ? orders.find((o) => o.id === table.current_order_id && isOrderBillable(o)) ??
        orders.find((o) => doesOrderBelongToTable(o, table) && isOrderBillable(o))
      : orders.find((o) => doesOrderBelongToTable(o, table) && isOrderBillable(o));

    if (!billableOrder) {
      toast.error("Nenhum pedido ativo nesta mesa");
      return;
    }
    // Ensure the table object passed has the order id for the dialog
    setCloseDialogTable({ ...table, current_order_id: billableOrder.id });
  };

  const ordersByTableOrderId = useMemo(() => {
    const map = new Map<string, typeof orders[0]>();
    orders.forEach((o) => map.set(o.id, o));
    return map;
  }, [orders]);

  const handleConfirmClose = async () => {
    if (!closeDialogTable || !closeDialogTable.current_order_id) return;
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
      setScreen("tables");
    } catch {
      toast.error("Erro ao encerrar mesa");
    } finally {
      setClosingTableId(null);
    }
  };

  // ─── LOGIN SCREEN ───
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword.trim()) {
      toast.error("Preencha email e senha");
      return;
    }
    setLoginLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: loginPassword,
      });
      if (error) throw error;
      toast.success("Login realizado! ✅");
    } catch (err: any) {
      toast.error(err.message || "Erro no login");
    } finally {
      setLoginLoading(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="w-full max-w-sm space-y-6">
          <div className="text-center space-y-1">
            <div className="flex items-center justify-center gap-2 mb-2">
              <Waves className="h-8 w-8 text-primary" />
              <h1 className="text-2xl font-bold text-foreground">BeachServe</h1>
            </div>
            <p className="text-muted-foreground text-sm">Acesso do Garçom</p>
          </div>

          <form onSubmit={handleLogin} className="bg-card rounded-2xl border border-border p-6 space-y-4">
            <div>
              <label className="text-sm font-medium text-foreground">Email</label>
              <input
                type="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="seu@email.com"
                autoComplete="email"
                className="w-full mt-1 px-4 py-3 rounded-xl bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition text-base"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-foreground">Senha</label>
              <input
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Sua senha"
                autoComplete="current-password"
                className="w-full mt-1 px-4 py-3 rounded-xl bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition text-base"
              />
            </div>
            <Button type="submit" disabled={loginLoading} className="w-full h-12 text-base gap-2">
              <LogIn className="h-4 w-4" />
              {loginLoading ? "Entrando..." : "Entrar"}
            </Button>
          </form>
        </div>
      </div>
    );
  }

  // ─── TABLES SCREEN ───
  if (screen === "tables") {
    const myTables = tables.filter((t) => t.status !== "bill_requested" && isTableInService(t, user.id));
    const freeTables = tables.filter(
      (t) => t.status === "free" && t.assigned_waiter_id !== user.id
    );
    const reservedTables = tables.filter(
      (t) => t.status === "reserved" && t.assigned_waiter_id !== user.id
    );
    const billRequestedTables = tables.filter(
      (t) => t.status === "bill_requested"
    );
    const tablesWithCalls = new Set(waiterCalls.map((c) => c.table_name));

    return (
      <div className="min-h-screen bg-background">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-primary text-primary-foreground px-4 py-3 flex items-center justify-between safe-top">
          <div>
            <h1 className="text-lg font-bold">🏖️ BeachServe</h1>
            <p className="text-xs opacity-80">Garçom</p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="text-primary-foreground hover:bg-primary-foreground/10"
            onClick={signOut}
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>

        <div className="p-4 space-y-4">
          <OrderCancellationAlerts />
          {/* Ready Order Alerts */}
          {readyAlerts.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold text-emerald-700 mb-2 flex items-center gap-1">
                <UtensilsCrossed className="h-4 w-4 animate-pulse" />
                Pedidos Prontos ({readyAlerts.length})
              </h2>
              <div className="space-y-2">
                {readyAlerts.map((alert) => (
                  <div
                    key={alert.orderId}
                    className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-foreground">🍽️ Pedido #{alert.orderNumber}</p>
                      <p className="text-xs text-muted-foreground">{alert.tableName}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 gap-1 border-emerald-500/30 text-foreground"
                      onClick={() => dismissReadyAlert(alert.orderId)}
                    >
                      <Check className="h-3 w-3" />
                      OK
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Waiter Calls */}
          {waiterCalls.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold text-destructive mb-2 flex items-center gap-1">
                <Bell className="h-4 w-4 animate-pulse" />
                Chamados ({waiterCalls.length})
              </h2>
              <div className="space-y-2">
                {waiterCalls.map((call) => (
                  <div
                    key={call.id}
                    className="flex items-center justify-between bg-destructive/10 border border-destructive/30 rounded-xl px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-foreground">{call.table_name}{call.reason === "bill" ? " — pediu a conta" : ""}</p>
                      <p className="text-xs text-muted-foreground">
                        {call.guest_name} • {new Date(call.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 gap-1 border-destructive/30 text-foreground"
                      onClick={() => handleDismissCall(call.id)}
                    >
                      <Check className="h-3 w-3" />
                      Atender
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* My Tables */}
          {myTables.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold text-muted-foreground mb-2 flex items-center gap-1">
                <UserCheck className="h-4 w-4" />
                Mesas em Atendimento ({myTables.length})
              </h2>
              <div className="grid grid-cols-3 gap-3">
                {myTables.map((t) => {
                  const hasReadyOrder = orders.some(
                    (o) => doesOrderBelongToTable(o, t) && o.status === "pronto"
                  );
                  const hasCall = tablesWithCalls.has(t.name);
                  const tableActiveOrders = orders.filter(
                    (o) => doesOrderBelongToTable(o, t) && o.status !== "cancelado" && o.status !== "entregue"
                  );
                  const allItems = tableActiveOrders.flatMap((o) =>
                    (o.order_items || []).map((oi) => ({
                      id: oi.id,
                      qty: oi.quantity,
                      name: oi.menu_items?.name || "Item",
                      isReady: o.status === "pronto",
                    }))
                  );
                  return (
                    <button
                      key={t.id}
                      onClick={() => (allItems.length > 0 ? openTableOrders(t.id) : openTableDetail(t.id))}
                      className={cn(
                        "relative flex flex-col items-center p-3 rounded-2xl border-2 active:scale-95 transition-transform",
                        hasCall
                          ? "bg-destructive/10 border-destructive animate-pulse shadow-[0_0_15px_rgba(239,68,68,0.4)]"
                          : hasReadyOrder
                          ? "bg-emerald-50 border-emerald-400 animate-pulse"
                          : t.status === "occupied"
                          ? "bg-amber-50 border-amber-200"
                          : "bg-primary/5 border-primary/30"
                      )}
                    >
                      {hasCall && (
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); dismissCallByTable(t.name, e as any); }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              dismissCallByTable(t.name, e as any);
                            }
                          }}
                          className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full p-2 shadow-lg z-20 animate-bounce cursor-pointer"
                        >
                          <Bell className="h-4 w-4" />
                        </div>
                      )}
                      {!hasCall && hasReadyOrder && (
                        <div className="absolute -top-1 -right-1 bg-emerald-500 text-white rounded-full p-1">
                          <UtensilsCrossed className="h-3 w-3" />
                        </div>
                      )}
                      <Armchair className={cn("h-5 w-5 mb-1", hasCall ? "text-destructive" : "text-primary")} />
                      <span className="text-sm font-bold text-foreground">{t.name}</span>
                      <Badge
                        variant="secondary"
                        className={cn(
                          "text-[10px] mt-1",
                          hasCall
                            ? "bg-destructive/20 text-destructive"
                            : t.status === "occupied"
                            ? "bg-amber-200 text-amber-800"
                            : "bg-primary/20 text-primary"
                        )}
                      >
                        {hasCall ? "🔔 Chamando!" : t.status === "occupied" ? "Ocupada" : "Atribuída"}
                      </Badge>
                      {allItems.length > 0 && (
                        <div className="w-full mt-2 space-y-1.5">
                          <div
                            role="button"
                            tabIndex={0}
                            aria-label={`Abrir pedidos da ${t.name}`}
                            onClick={(e) => handleOpenOrdersShortcut(t.id, e)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                handleOpenOrdersShortcut(t.id, e);
                              }
                            }}
                            className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-primary/10 border border-primary/20 py-1 cursor-pointer hover:bg-primary/20 transition-colors"
                          >
                            <ShoppingCart className="h-3.5 w-3.5 text-primary" />
                            <span className="text-[10px] font-semibold text-primary">Pedidos</span>
                          </div>

                          <div
                            role="button"
                            tabIndex={0}
                            onClick={(e) => handleOpenOrdersShortcut(t.id, e)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                handleOpenOrdersShortcut(t.id, e);
                              }
                            }}
                            className="w-full max-h-16 overflow-y-auto text-left scrollbar-thin bg-background/50 rounded-lg p-1 cursor-pointer hover:bg-background/80 transition-colors"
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
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Free Tables */}
          {freeTables.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold text-muted-foreground mb-2">
                Mesas Livres ({freeTables.length})
              </h2>
              <div className="grid grid-cols-3 gap-3">
                {freeTables.map((t) => {
                  const hasCall = tablesWithCalls.has(t.name);
                  const freeTableOrders = orders.filter(
                    (o) => doesOrderBelongToTable(o, t) && o.status !== "cancelado" && o.status !== "entregue"
                  );
                  const freeItems = freeTableOrders.flatMap((o) =>
                    (o.order_items || []).map((oi) => ({ id: oi.id, qty: oi.quantity, name: oi.menu_items?.name || "Item", isReady: o.status === "pronto" }))
                  );
                  return (
                    <button
                      key={t.id}
                      onClick={() => (freeItems.length > 0 ? openTableOrders(t.id) : openTableDetail(t.id))}
                      className={cn(
                        "relative flex flex-col items-center p-3 rounded-2xl border-2 active:scale-95 transition-transform",
                        hasCall
                          ? "bg-destructive/10 border-destructive animate-pulse shadow-[0_0_15px_rgba(239,68,68,0.4)]"
                          : "bg-emerald-50 border-emerald-200"
                      )}
                    >
                      {hasCall && (
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); dismissCallByTable(t.name, e as any); }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              dismissCallByTable(t.name, e as any);
                            }
                          }}
                          className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full p-2 shadow-lg z-20 animate-bounce cursor-pointer"
                        >
                          <Bell className="h-4 w-4" />
                        </div>
                      )}
                      <Armchair className={cn("h-5 w-5 mb-1", hasCall ? "text-destructive" : "text-emerald-600")} />
                      <span className={cn("text-sm font-bold", hasCall ? "text-foreground" : "text-emerald-800")}>{t.name}</span>
                      {hasCall ? (
                        <Badge variant="secondary" className="text-[10px] mt-1 bg-destructive/20 text-destructive">🔔 Chamando!</Badge>
                      ) : (
                        <span className="text-xs text-emerald-600">{t.capacity} lug.</span>
                      )}
                      {freeItems.length > 0 && (
                        <div className="w-full mt-2 space-y-1.5">
                          <div
                            role="button"
                            tabIndex={0}
                            aria-label={`Abrir pedidos da ${t.name}`}
                            onClick={(e) => handleOpenOrdersShortcut(t.id, e)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                handleOpenOrdersShortcut(t.id, e);
                              }
                            }}
                            className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-primary/10 border border-primary/20 py-1 cursor-pointer hover:bg-primary/20 transition-colors"
                          >
                            <ShoppingCart className="h-3.5 w-3.5 text-primary" />
                            <span className="text-[10px] font-semibold text-primary">Pedidos</span>
                          </div>

                          <div
                            role="button"
                            tabIndex={0}
                            onClick={(e) => handleOpenOrdersShortcut(t.id, e)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                handleOpenOrdersShortcut(t.id, e);
                              }
                            }}
                            className="w-full max-h-16 overflow-y-auto text-left scrollbar-thin bg-background/50 rounded-lg p-1 cursor-pointer hover:bg-background/80 transition-colors"
                          >
                            {freeItems.map((item) => (
                              <p
                                key={item.id}
                                className={cn(
                                  "text-[10px] truncate leading-tight",
                                  item.isReady ? "text-destructive font-semibold animate-pulse" : "text-muted-foreground"
                                )}
                              >
                                {item.qty}x {item.name}
                              </p>
                            ))}
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Reserved Tables */}
          {reservedTables.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold text-muted-foreground mb-2">
                🟡 Reservadas ({reservedTables.length})
              </h2>
              <div className="grid grid-cols-3 gap-3">
                {reservedTables.map((t) => {
                  const hasCall = tablesWithCalls.has(t.name);
                  const resTableOrders = orders.filter(
                    (o) => doesOrderBelongToTable(o, t) && o.status !== "cancelado" && o.status !== "entregue"
                  );
                  const resItems = resTableOrders.flatMap((o) =>
                    (o.order_items || []).map((oi) => ({ id: oi.id, qty: oi.quantity, name: oi.menu_items?.name || "Item", isReady: o.status === "pronto" }))
                  );
                  return (
                    <button
                      key={t.id}
                      onClick={() => (resItems.length > 0 ? openTableOrders(t.id) : openTableDetail(t.id))}
                      className={cn(
                        "relative flex flex-col items-center p-3 rounded-2xl border-2 active:scale-95 transition-transform",
                        hasCall
                          ? "bg-destructive/10 border-destructive animate-pulse shadow-[0_0_15px_rgba(239,68,68,0.4)]"
                          : "bg-amber-50 border-amber-200"
                      )}
                    >
                      {hasCall && (
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); dismissCallByTable(t.name, e as any); }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              dismissCallByTable(t.name, e as any);
                            }
                          }}
                          className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full p-2 shadow-lg z-20 animate-bounce cursor-pointer"
                        >
                          <Bell className="h-4 w-4" />
                        </div>
                      )}
                      <Armchair className={cn("h-5 w-5 mb-1", hasCall ? "text-destructive" : "text-amber-600")} />
                      <span className={cn("text-sm font-bold", hasCall ? "text-foreground" : "text-amber-800")}>{t.name}</span>
                      <span className={cn("text-xs", hasCall ? "text-destructive" : "text-amber-600")}>
                        {hasCall ? "🔔 Chamando!" : "Reservada"}
                      </span>
                      {resItems.length > 0 && (
                        <div className="w-full mt-2 space-y-1.5">
                          <div
                            role="button"
                            tabIndex={0}
                            aria-label={`Abrir pedidos da ${t.name}`}
                            onClick={(e) => handleOpenOrdersShortcut(t.id, e)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                handleOpenOrdersShortcut(t.id, e);
                              }
                            }}
                            className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-primary/10 border border-primary/20 py-1 cursor-pointer hover:bg-primary/20 transition-colors"
                          >
                            <ShoppingCart className="h-3.5 w-3.5 text-primary" />
                            <span className="text-[10px] font-semibold text-primary">Pedidos</span>
                          </div>

                          <div
                            role="button"
                            tabIndex={0}
                            onClick={(e) => handleOpenOrdersShortcut(t.id, e)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                handleOpenOrdersShortcut(t.id, e);
                              }
                            }}
                            className="w-full max-h-16 overflow-y-auto text-left scrollbar-thin bg-background/50 rounded-lg p-1 cursor-pointer hover:bg-background/80 transition-colors"
                          >
                            {resItems.map((item) => (
                              <p
                                key={item.id}
                                className={cn(
                                  "text-[10px] truncate leading-tight",
                                  item.isReady ? "text-destructive font-semibold animate-pulse" : "text-muted-foreground"
                                )}
                              >
                                {item.qty}x {item.name}
                              </p>
                            ))}
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bill Requested Tables */}
          {billRequestedTables.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold text-muted-foreground mb-2">
                🔴 Conta Pedida ({billRequestedTables.length})
              </h2>
              <div className="grid grid-cols-3 gap-3">
                {billRequestedTables.map((t) => {
                  const hasCall = tablesWithCalls.has(t.name);
                  const billTableOrders = orders.filter(
                    (o) => o.table_name === t.name && o.status !== "cancelado"
                  );
                  const billItems = billTableOrders.flatMap((o) =>
                    (o.order_items || []).map((oi) => ({ id: oi.id, qty: oi.quantity, name: oi.menu_items?.name || "Item", isReady: o.status === "pronto" }))
                  );
                  return (
                    <button
                      key={t.id}
                      onClick={() => openTableOrders(t.id)}
                      aria-label={`Conferir consumo da ${t.name}`}
                      className={cn(
                        "relative flex flex-col items-center p-3 rounded-2xl border-2 active:scale-95 transition-transform",
                        hasCall
                          ? "bg-destructive/10 border-destructive animate-pulse shadow-[0_0_15px_rgba(239,68,68,0.4)]"
                          : "bg-destructive/10 border-destructive/30"
                      )}
                    >
                      {hasCall && (
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); dismissCallByTable(t.name, e as any); }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              dismissCallByTable(t.name, e as any);
                            }
                          }}
                          className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full p-2 shadow-lg z-20 animate-bounce cursor-pointer"
                        >
                          <Bell className="h-4 w-4" />
                        </div>
                      )}
                      <Receipt className="h-5 w-5 text-destructive mb-1" />
                      <span className="text-sm font-bold text-foreground">{t.name}</span>
                      <span className="text-xs text-destructive">
                        {hasCall ? "🔔 Chamando!" : "Conta pedida — conferir consumo"}
                      </span>
                      {billItems.length > 0 && (
                        <div className="w-full mt-2 space-y-1.5">
                          <div
                            role="button"
                            tabIndex={0}
                            aria-label={`Abrir pedidos da ${t.name}`}
                            onClick={(e) => handleOpenOrdersShortcut(t.id, e)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                handleOpenOrdersShortcut(t.id, e);
                              }
                            }}
                            className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-primary/10 border border-primary/20 py-1 cursor-pointer hover:bg-primary/20 transition-colors"
                          >
                            <ShoppingCart className="h-3.5 w-3.5 text-primary" />
                            <span className="text-[10px] font-semibold text-primary">Pedidos</span>
                          </div>

                          <div
                            role="button"
                            tabIndex={0}
                            onClick={(e) => handleOpenOrdersShortcut(t.id, e)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                handleOpenOrdersShortcut(t.id, e);
                              }
                            }}
                            className="w-full max-h-16 overflow-y-auto text-left scrollbar-thin bg-background/50 rounded-lg p-1 cursor-pointer hover:bg-background/80 transition-colors"
                          >
                            {billItems.map((item) => (
                              <p
                                key={item.id}
                                className={cn(
                                  "text-[10px] truncate leading-tight",
                                  item.isReady ? "text-destructive font-semibold animate-pulse" : "text-muted-foreground"
                                )}
                              >
                                {item.qty}x {item.name}
                              </p>
                            ))}
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tables.length === 0 && (
            <p className="text-center text-muted-foreground py-12">
              Nenhuma mesa cadastrada
            </p>
          )}
        </div>

        {/* Close table dialog */}
        {closeDialogTable && (
          <CloseTableDialog
            table={closeDialogTable}
            order={closeDialogTable.current_order_id ? ordersByTableOrderId.get(closeDialogTable.current_order_id) : undefined}
            onClose={() => setCloseDialogTable(null)}
            onConfirm={handleConfirmClose}
            loading={closingTableId === closeDialogTable.id}
          />
        )}
      </div>
    );
  }

  // ─── Liberar mesa handler ───
  const handleFreeTable = async () => {
    if (!selectedTable) return;
    try {
      await updateTable.mutateAsync({
        id: selectedTable.id,
        status: "free",
        assigned_waiter_id: null,
        current_order_id: null,
      });
      toast.success(`${selectedTable.name} liberada! ✅`);
      setScreen("tables");
    } catch {
      toast.error("Erro ao liberar mesa");
    }
  };

  // ─── TABLE DETAIL SCREEN ───
  if (screen === "table-detail" && selectedTable) {
    const isMyTable = selectedTable.assigned_waiter_id === user.id;
    const activeTableOrders = tableOrders.filter(
      (o) => o.status !== "entregue"
    );
    const billableTableOrders = tableOrders.filter((o) => isOrderBillable(o));
    const tableTotal = tableOrders.reduce((s, o) => s + Number(o.total), 0);
    const hasReadyOrder = activeTableOrders.some((o) => o.status === "pronto");

    // Sub-screen state for orders view

    if (showOrders) {
      return (
        <div className="min-h-screen bg-background flex flex-col">
          <div className="sticky top-0 z-10 bg-primary text-primary-foreground px-4 py-3 flex items-center gap-3 safe-top">
            <Button
              size="icon"
              variant="ghost"
              className="text-primary-foreground hover:bg-primary-foreground/10 h-8 w-8"
              onClick={() => setShowOrders(false)}
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="flex-1">
              <h1 className="text-base font-bold">{selectedTable.status === "bill_requested" ? "Conferir consumo" : "Pedidos"} — {selectedTable.name}</h1>
            </div>
          </div>
          <div className="flex-1 p-4 space-y-3">
            <CashRequests tableId={selectedTable.id} />
            <BillShares tableId={selectedTable.id} />
            {selectedTable.status === "bill_requested" ? (
              <BillReview orders={tableOrders} feePercent={activeTenant?.service_fee_percent ?? 0} />
            ) : activeTableOrders.length > 0 ? (
              <>
                {activeTableOrders.map((order) => {
                  const statusConfig: Record<string, { label: string; emoji: string; color: string; step: number }> = {
                    novo: { label: "Recebido", emoji: "📋", color: "text-blue-600", step: 1 },
                    preparando: { label: "Preparando", emoji: "👨‍🍳", color: "text-amber-600", step: 2 },
                    pronto: { label: "Pronto", emoji: "✅", color: "text-emerald-600", step: 3 },
                    entregue: { label: "Entregue", emoji: "🍽️", color: "text-muted-foreground", step: 4 },
                    cancelado: { label: "Cancelado", emoji: "❌", color: "text-destructive", step: 0 },
                  };
                  const st = statusConfig[order.status] || { label: order.status, emoji: "❓", color: "text-muted-foreground", step: 0 };
                  const steps = ["Recebido", "Preparando", "Pronto", "Entregue"];

                  return (
                    <div key={order.id} className="bg-card border border-border rounded-2xl overflow-hidden">
                      <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                        <div>
                          <span className="text-sm font-bold text-foreground">Pedido #{order.order_number}</span>
                          <p className="text-xs text-muted-foreground">
                            {new Date(order.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                          </p>
                        </div>
                        <span className={cn("text-sm font-semibold", st.color)}>
                          {st.emoji} {st.label}
                        </span>
                      </div>

                      {order.status !== "cancelado" && (
                        <div className="px-4 py-3 border-b border-border">
                          <div className="flex items-center gap-1">
                            {steps.map((stepLabel, i) => {
                              const stepNum = i + 1;
                              const isActive = st.step >= stepNum;
                              const isCurrent = st.step === stepNum;
                              return (
                                <div key={stepLabel} className="flex-1 flex flex-col items-center gap-1">
                                  <div className={cn("h-1.5 w-full rounded-full transition-colors", isActive ? "bg-primary" : "bg-secondary")} />
                                  <span className={cn(
                                    "text-[10px] leading-tight text-center",
                                    isCurrent ? "text-primary font-bold" : isActive ? "text-muted-foreground" : "text-muted-foreground/50"
                                  )}>
                                    {stepLabel}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="px-4 py-3 space-y-2">
                        {order.order_items.map((item) => (
                          <div key={item.id} className="flex items-center justify-between">
                            <span className="text-sm text-foreground">{item.quantity}x {item.menu_items?.name || "Item"}</span>
                            <span className="text-sm font-medium text-muted-foreground">R$ {(item.unit_price * item.quantity).toFixed(2)}</span>
                          </div>
                        ))}
                        <div className="flex items-center justify-between pt-2 border-t border-border">
                          <span className="text-sm font-bold text-foreground">Total</span>
                          <span className="text-sm font-bold text-primary">R$ {Number(order.total).toFixed(2)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {tableTotal > 0 && (
                  <div className="bg-primary/5 border border-primary/20 rounded-xl p-4 flex justify-between items-center">
                    <span className="text-sm font-semibold text-foreground">Total da Mesa</span>
                    <span className="text-lg font-bold text-primary">R$ {tableTotal.toFixed(2)}</span>
                  </div>
                )}
              </>
            ) : (
              <div className="text-center py-12 text-muted-foreground">
                <ClipboardList className="h-10 w-10 mx-auto mb-2 opacity-30" />
                <p className="text-sm">Nenhum pedido ativo</p>
              </div>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-background flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-primary text-primary-foreground px-4 py-3 flex items-center gap-3 safe-top">
          <Button
            size="icon"
            variant="ghost"
            className="text-primary-foreground hover:bg-primary-foreground/10 h-8 w-8"
            onClick={() => setScreen("tables")}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex-1">
            <h1 className="text-base font-bold">{selectedTable.name}</h1>
            <p className="text-xs opacity-80">
              {isMyTable ? "Minha mesa" : selectedTable.status === "free" ? "Livre" : selectedTable.status === "reserved" ? "Reservada" : "Mesa disponível"}
            </p>
          </div>
        </div>

        <div className="flex-1 p-4 space-y-6">
          {/* Ready order alert */}
          {hasReadyOrder && (
            <div className="bg-emerald-500/10 border-2 border-emerald-500/40 rounded-2xl p-4 flex items-center gap-3 animate-pulse">
              <UtensilsCrossed className="h-6 w-6 text-emerald-600 animate-bounce" />
              <div>
                <p className="text-sm font-bold text-emerald-800">Pedido Pronto! 🍽️</p>
                <p className="text-xs text-emerald-600">Há pedidos prontos para entregar</p>
              </div>
            </div>
          )}

          {/* Action icons grid */}
          <div className="grid grid-cols-3 gap-2">
            {/* Ocupar */}
            <button
              onClick={handleAssignTable}
              disabled={isMyTable}
              className={cn(
                "flex flex-col items-center gap-1.5 p-2 rounded-2xl transition-transform border-2 min-h-24",
                isMyTable
                  ? "bg-secondary/40 border-border cursor-not-allowed"
                  : "bg-primary/10 border-primary/30 active:scale-95"
              )}
            >
              <div className={cn("h-10 w-10 rounded-full flex items-center justify-center", isMyTable ? "bg-secondary" : "bg-primary/20")}>
                <UserCheck className={cn("h-5 w-5", isMyTable ? "text-muted-foreground" : "text-primary")} />
              </div>
              <span className={cn("text-[11px] font-semibold text-center leading-tight", isMyTable ? "text-muted-foreground" : "text-primary")}>Ocupar</span>
            </button>

            {/* Liberar */}
            <button
              onClick={handleFreeTable}
              disabled={!isMyTable}
              className={cn(
                "flex flex-col items-center gap-1.5 p-2 rounded-2xl transition-transform border-2 min-h-24",
                !isMyTable
                  ? "bg-secondary/40 border-border cursor-not-allowed"
                  : "bg-amber-500/10 border-amber-500/30 active:scale-95"
              )}
            >
              <div className={cn("h-10 w-10 rounded-full flex items-center justify-center", !isMyTable ? "bg-secondary" : "bg-amber-500/20")}>
                <LogOut className={cn("h-5 w-5", !isMyTable ? "text-muted-foreground" : "text-amber-600")} />
              </div>
              <span className={cn("text-[11px] font-semibold text-center leading-tight", !isMyTable ? "text-muted-foreground" : "text-amber-700")}>Liberar</span>
            </button>

            {/* Conta */}
            {(() => {
              const hasBillableOrder = !!selectedTable.current_order_id || billableTableOrders.length > 0;
              const contaDisabled = !isMyTable || !hasBillableOrder;
              return (
                <button
                  onClick={() => handleOpenCloseDialog(selectedTable)}
                  disabled={contaDisabled}
                  className={cn(
                    "flex flex-col items-center gap-1.5 p-2 rounded-2xl transition-transform border-2 min-h-24",
                    contaDisabled
                      ? "bg-secondary/40 border-border cursor-not-allowed"
                      : "bg-destructive/10 border-destructive/30 active:scale-95"
                  )}
                >
                  <div className={cn(
                    "h-10 w-10 rounded-full flex items-center justify-center",
                    contaDisabled ? "bg-secondary" : "bg-destructive/20"
                  )}>
                    <Receipt className={cn("h-5 w-5", contaDisabled ? "text-muted-foreground" : "text-destructive")} />
                  </div>
                  <span className={cn("text-[11px] font-semibold text-center leading-tight", contaDisabled ? "text-muted-foreground" : "text-destructive")}>Conta</span>
                </button>
              );
            })()}
          </div>

          {/* Novo Pedido & Ver Pedidos */}
          <div className="grid grid-cols-2 gap-2">
            <Button
              className="h-14 gap-2 text-base"
              onClick={() => { setCart([]); setSearch(""); setSelectedCategory("todos"); setScreen("order"); }}
            >
              <Plus className="h-5 w-5" />
              Novo Pedido
            </Button>
            <Button
              variant="outline"
              className="h-14 gap-2 text-base"
              onClick={() => setShowOrders(true)}
              disabled={activeTableOrders.length === 0}
            >
              <ShoppingCart className="h-5 w-5" />
              Pedidos ({activeTableOrders.length})
            </Button>
          </div>

          {/* Quick info */}
          {isMyTable && tableTotal > 0 && (
            <div className="bg-primary/5 border border-primary/20 rounded-xl p-4 flex justify-between items-center">
              <span className="text-sm font-semibold text-foreground">Total da Mesa</span>
              <span className="text-lg font-bold text-primary">R$ {tableTotal.toFixed(2)}</span>
            </div>
          )}
        </div>

        {/* Close table dialog */}
        {closeDialogTable && (
          <CloseTableDialog
            table={closeDialogTable}
            order={closeDialogTable.current_order_id ? ordersByTableOrderId.get(closeDialogTable.current_order_id) : undefined}
            onClose={() => setCloseDialogTable(null)}
            onConfirm={handleConfirmClose}
            loading={closingTableId === closeDialogTable.id}
          />
        )}
      </div>
    );
  }

  // ─── ORDER/CARDÁPIO SCREEN ───
  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-primary text-primary-foreground px-4 py-3 flex items-center gap-3 safe-top">
        <Button
          size="icon"
          variant="ghost"
          className="text-primary-foreground hover:bg-primary-foreground/10 h-8 w-8"
          onClick={() => setScreen("table-detail")}
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="flex-1">
          <h1 className="text-base font-bold">
            Cardápio — {selectedTable?.name || "Pedido"}
          </h1>
          <p className="text-xs opacity-80">Selecione os itens</p>
        </div>
        {cartCount > 0 && (
          <Badge className="bg-primary-foreground text-primary font-bold">
            <ShoppingCart className="h-3 w-3 mr-1" />
            {cartCount}
          </Badge>
        )}
      </div>

      {/* Search */}
      <div className="px-4 pt-3 pb-1">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar produto..."
            className="pl-9 h-10"
          />
        </div>
      </div>

      {/* Categories */}
      <div className="flex gap-2 overflow-x-auto px-4 py-2 no-scrollbar">
        {categories.map((cat) => (
          <Button
            key={cat}
            size="sm"
            variant={selectedCategory === cat ? "default" : "outline"}
            onClick={() => setSelectedCategory(cat)}
            className="whitespace-nowrap text-xs h-8 shrink-0"
          >
            {cat === "todos" ? "Todos" : categoryLabels[cat] || cat}
          </Button>
        ))}
      </div>

      {/* Products */}
      <div className="flex-1 overflow-y-auto px-4 pb-2">
        <div className="grid grid-cols-2 gap-2">
          {filteredItems.map((item) => {
            const inCart = cart.find((c) => c.menuItem.id === item.id);
            return (
              <button
                key={item.id}
                onClick={() => addToCart(item)}
                className={cn(
                  "rounded-xl p-3 text-left active:scale-95 transition-transform border-2",
                  inCart
                    ? "border-primary bg-primary/5"
                    : "border-border bg-card"
                )}
              >
                {item.image && (
                  <img
                    src={item.image}
                    alt={item.name}
                    className="w-full h-16 object-cover rounded-lg mb-1.5"
                  />
                )}
                <p className="text-sm font-medium text-foreground truncate">
                  {item.name}
                </p>
                <p className="text-primary font-bold text-sm">
                  R$ {item.price.toFixed(2)}
                </p>
                {inCart && (
                  <Badge variant="default" className="mt-1 text-xs">
                    {inCart.quantity}x
                  </Badge>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Cart bottom sheet */}
      {cart.length > 0 && (
        <div className="border-t border-border bg-card px-4 pt-3 pb-safe space-y-2">
          <div className="max-h-40 overflow-y-auto space-y-2">
            {cart.map((c) => (
              <div key={c.menuItem.id} className="space-y-1">
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">
                      {c.menuItem.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      R$ {(c.menuItem.price * c.quantity).toFixed(2)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-7 w-7"
                      onClick={() => updateQuantity(c.menuItem.id, -1)}
                    >
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="text-sm font-bold w-5 text-center">
                      {c.quantity}
                    </span>
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-7 w-7"
                      onClick={() => updateQuantity(c.menuItem.id, 1)}
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive"
                      onClick={() =>
                        setCart((p) =>
                          p.filter((x) => x.menuItem.id !== c.menuItem.id)
                        )
                      }
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
                <input
                  type="text"
                  value={c.notes || ""}
                  onChange={(e) => updateNotes(c.menuItem.id, e.target.value)}
                  placeholder="Obs: sem cebola..."
                  className="w-full text-xs px-2 py-1 rounded-md bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
                />
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="font-bold text-foreground">
              Total: R$ {cartTotal.toFixed(2)}
            </span>
            <Button
              className="gap-2 h-11 px-6"
              onClick={handleSendOrder}
              disabled={sending}
            >
              <Send className="h-4 w-4" />
              {sending ? "Enviando..." : "Enviar Pedido"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
