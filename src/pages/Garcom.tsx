import { useState, useMemo, useEffect, useCallback } from "react";
import { useTables } from "@/hooks/use-tables";
import { useMenuItems, DbMenuItem } from "@/hooks/use-menu-items";
import { useOrders } from "@/hooks/use-orders";
import { useAppSettings } from "@/hooks/use-app-settings";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import CloseTableDialog from "@/components/garcom/CloseTableDialog";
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
} from "lucide-react";
import { cn } from "@/lib/utils";

type CartItem = {
  menuItem: DbMenuItem;
  quantity: number;
  notes?: string;
};

const categoryLabels: Record<string, string> = {
  bebidas: "🍹 Bebidas",
  drinks: "🍸 Drinks",
  petiscos: "🥨 Petiscos",
  pratos: "🍽️ Pratos",
  sobremesas: "🍰 Sobremesas",
  hamburgueres: "🍔 Hambúrgueres",
  pizzas: "🍕 Pizzas",
  sorvetes: "🍦 Sorvetes",
  doces: "🍬 Doces",
  bolos: "🎂 Bolos",
};

type Screen = "tables" | "order";

export default function Garcom() {
  const { user, signOut } = useAuth();
  const { tables, updateTable } = useTables();
  const { menuItems } = useMenuItems();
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

  // Waiter calls state
  type WaiterCall = { id: string; table_name: string; guest_name: string; created_at: string; assigned_waiter_id: string | null };
  const [waiterCalls, setWaiterCalls] = useState<WaiterCall[]>([]);
  const waiterCallMode = getSetting("waiter_call_mode") || "broadcast";

  const loadWaiterCalls = useCallback(async () => {
    if (!user) return;
    let query = supabase
      .from("waiter_calls")
      .select("id, table_name, guest_name, created_at, assigned_waiter_id")
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    // In assigned mode, show only calls for this waiter OR unassigned
    if (waiterCallMode === "assigned") {
      query = query.or(`assigned_waiter_id.eq.${user.id},assigned_waiter_id.is.null`);
    }

    const { data } = await query;
    if (data) setWaiterCalls(data);
  }, [user, waiterCallMode]);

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
      // Urgent double-beep pattern
      playTone(880, 0, 0.15);
      playTone(1100, 0.2, 0.15);
      playTone(880, 0.4, 0.15);
    } catch {}
  }, []);

  const prevCallCountRef = useRef(0);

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

  // Map order by id for quick lookup
  const ordersByTableOrderId = useMemo(() => {
    const map = new Map<string, typeof orders[0]>();
    orders.forEach((o) => map.set(o.id, o));
    return map;
  }, [orders]);
  const selectedTable = tables.find((t) => t.id === selectedTableId);

  const availableItems = useMemo(
    () => menuItems.filter((i) => i.available),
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

  const openTable = (tableId: string) => {
    setSelectedTableId(tableId);
    setCart([]);
    setSearch("");
    setSelectedCategory("todos");
    setScreen("order");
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
      setScreen("tables");
    } catch {
      toast.error("Erro ao enviar pedido");
    } finally {
      setSending(false);
    }
  };

  const handleOpenCloseDialog = (e: React.MouseEvent, table: typeof tables[0]) => {
    e.stopPropagation();
    if (!table.current_order_id) {
      toast.error("Nenhum pedido vinculado a esta mesa");
      return;
    }
    setCloseDialogTable(table);
  };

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
      });
      toast.success(`${closeDialogTable.name} encerrada! ✅`);
      setCloseDialogTable(null);
    } catch {
      toast.error("Erro ao encerrar mesa");
    } finally {
      setClosingTableId(null);
    }
  };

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

          <form onSubmit={handleLogin} className="glass rounded-2xl p-6 space-y-4">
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
    const freeTables = tables.filter((t) => t.status === "free");
    const occupiedTables = tables.filter((t) => t.status === "occupied");
    const otherTables = tables.filter(
      (t) => t.status !== "free" && t.status !== "occupied"
    );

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
                      <p className="text-sm font-bold text-foreground">{call.table_name}</p>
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

          {/* Free tables */}
          {freeTables.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold text-muted-foreground mb-2">
                Mesas Livres ({freeTables.length})
              </h2>
              <div className="grid grid-cols-3 gap-3">
                {freeTables.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => openTable(t.id)}
                    className="flex flex-col items-center justify-center p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-200 active:scale-95 transition-transform"
                  >
                    <Armchair className="h-6 w-6 text-emerald-600 mb-1" />
                    <span className="text-sm font-bold text-emerald-800">
                      {t.name}
                    </span>
                    <span className="text-xs text-emerald-600">
                      {t.capacity} lug.
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Occupied tables */}
          {occupiedTables.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold text-muted-foreground mb-2">
                Mesas Ocupadas ({occupiedTables.length})
              </h2>
              <div className="grid grid-cols-3 gap-3">
                {occupiedTables.map((t) => {
                  const tableOrder = t.current_order_id ? ordersByTableOrderId.get(t.current_order_id) : undefined;
                  const orderTotal = tableOrder ? Number(tableOrder.total) : 0;
                  return (
                    <div
                      key={t.id}
                      className="relative flex flex-col items-center justify-center p-4 rounded-2xl bg-amber-50 border-2 border-amber-200 active:scale-95 transition-transform"
                    >
                      <button
                        onClick={() => openTable(t.id)}
                        className="flex flex-col items-center w-full"
                      >
                        <Armchair className="h-6 w-6 text-amber-600 mb-1" />
                        <span className="text-sm font-bold text-amber-800">
                          {t.name}
                        </span>
                        {orderTotal > 0 && (
                          <span className="text-xs font-semibold text-primary mt-0.5">
                            R$ {orderTotal.toFixed(2)}
                          </span>
                        )}
                        <Badge
                          variant="secondary"
                          className="text-[10px] mt-1 bg-amber-200 text-amber-800"
                        >
                          Ocupada
                        </Badge>
                      </button>
                      <button
                        onClick={(e) => handleOpenCloseDialog(e, t)}
                        disabled={closingTableId === t.id}
                        className="absolute top-1.5 right-1.5 p-1.5 rounded-full bg-destructive/10 hover:bg-destructive/20 text-destructive transition-colors disabled:opacity-50"
                        title="Encerrar conta"
                      >
                        <Receipt className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Other tables */}
          {otherTables.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold text-muted-foreground mb-2">
                Outras ({otherTables.length})
              </h2>
              <div className="grid grid-cols-3 gap-3">
                {otherTables.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-col items-center justify-center p-4 rounded-2xl bg-muted border-2 border-border opacity-60"
                  >
                    <Armchair className="h-6 w-6 text-muted-foreground mb-1" />
                    <span className="text-sm font-bold text-muted-foreground">
                      {t.name}
                    </span>
                    <span className="text-[10px] text-muted-foreground capitalize">
                      {t.status === "reserved" ? "Reservada" : t.status}
                    </span>
                  </div>
                ))}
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

  // ─── ORDER SCREEN ───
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
          <h1 className="text-base font-bold">
            {selectedTable?.name || "Pedido"}
          </h1>
          <p className="text-xs opacity-80">
            {selectedTable?.status === "occupied"
              ? "Adicionar ao pedido"
              : "Novo pedido"}
          </p>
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
                  <Badge
                    variant="default"
                    className="mt-1 text-xs"
                  >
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
