import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useParams } from "react-router-dom";
import { useTenant } from "@/hooks/useTenant";
import { createRequestIdTracker, orderSignature } from "@/lib/request-id";
import { supabase } from "@/integrations/supabase/client";
import ContaScreen from "@/components/mesa/ContaScreen";
import GuestOrderCancellation from "@/components/mesa/GuestOrderCancellation";
import { useGuestOrderCancellations } from "@/hooks/use-order-cancellations";
import { canRequestOrderCancellation } from "@/lib/order-cancellation";
import { useBrandColor } from "@/hooks/use-brand-color";
import { StoreBanner, ClosedNotice } from "@/components/menu/StoreInfo";
import { orderBlockMessage } from "@/lib/order-rules";
import { useMenuItems } from "@/hooks/use-menu-items";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import MeatDonenessSelect from "@/components/menu/MeatDonenessSelect";
import { customerOrderItem, MeatDoneness } from "@/lib/meat-doneness";

import { toast } from "sonner";
import {
  Search,
  Plus,
  Minus,
  ShoppingCart,
  Trash2,
  Send,
  User,
  Phone,
  Waves,
  Receipt,
  X,
  Bell,
  
  LogOut,
  ClipboardList,
  UtensilsCrossed,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";

type CartItem = {
  id: string;
  name: string;
  price: number;
  quantity: number;
  image?: string | null;
  doneness?: MeatDoneness;
};

type GuestInfo = {
  id: string;
  session_token: string;
  name: string;
  phone: string;
};

type OrderItemWithMenu = {
  id: string;
  order_id: string;
  menu_item_id: string;
  quantity: number;
  unit_price: number;
  notes: string | null;
  guest_id: string | null;
  menu_items: { name: string };
};

type OrderWithItems = {
  id: string;
  order_number: number;
  status: string;
  total: number;
  created_at: string;
  order_items: OrderItemWithMenu[];
};

type Screen = "identify" | "menu" | "pedidos" | "orders";

const SESSION_KEY = "beachserve_guest_token";

type StoreInfo = {
  tenant_name?: string;
  logo_url?: string | null;
  banner_url?: string | null;
  primary_color?: string | null;
  description?: string | null;
  prep_time_minutes?: number | null;
  service_fee_percent?: number;
  open_now?: boolean;
};

export default function MesaCliente() {
  // O QR Code traz o código da mesa (os antigos traziam o id); o id real vem da consulta
  const { tableId: tableKey } = useParams<{ tableId: string }>();
  const [tableId, setTableId] = useState<string | undefined>();
  const [qrToken, setQrToken] = useState<string | null>(null);
  const requestIds = useRef(createRequestIdTracker());
  const { menuItems, categoryLabels } = useMenuItems();

  const [screen, setScreen] = useState<Screen>("identify");
  const [guest, setGuest] = useState<GuestInfo | null>(null);
  const { data: cancellations = [] } = useGuestOrderCancellations(tableId, guest?.session_token);
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [identifying, setIdentifying] = useState(false);

  const [tableName, setTableName] = useState("");
  const [tableTenantId, setTableTenantId] = useState<string | null>(null);
  // Perfil do estabelecimento da mesa: identidade, taxa de serviço e se está aberto agora
  const [store, setStore] = useState<StoreInfo | null>(null);
  useBrandColor(store?.primary_color);
  const isClosed = !!store && !store.open_now;
  const { setPublicTenantId } = useTenant();
  // O cardápio e os pedidos desta tela são do estabelecimento da mesa
  useEffect(() => {
    setPublicTenantId(tableTenantId);
    return () => setPublicTenantId(null);
  }, [tableTenantId, setPublicTenantId]);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("todos");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [sending, setSending] = useState(false);

  const [tableOrders, setTableOrders] = useState<OrderWithItems[]>([]);
  const [callingWaiter, setCallingWaiter] = useState(false);
  const [activeCall, setActiveCall] = useState<string | null>(null);
  const [tableStatus, setTableStatus] = useState<string>("");

  // Ready order notification state
  const knownReadyOrderIds = useRef<Set<string>>(new Set());
  const isInitialOrderLoad = useRef(true);
  const [readyAlert, setReadyAlert] = useState<{ orderNumber: number; orderId: string } | null>(null);

  // Encerra a sessão após a mesa ser liberada, nunca enquanto a conta está em pagamento.
  useEffect(() => {
    if (tableStatus !== "free") return;
    if (!guest) return;

    const timer = setTimeout(() => {
      localStorage.removeItem(SESSION_KEY);
      setGuest(null);
      setCart([]);
      setCartOpen(false);
      setTableOrders([]);
      setScreen("identify");
      setGuestName("");
      setGuestPhone("");
      toast.info("Sessão encerrada automaticamente. Obrigado pela visita! 🏖️");
    }, 10 * 60 * 1000); // 10 minutes

    return () => clearTimeout(timer);
  }, [tableStatus, guest]);


  // ─── READY ORDER NOTIFICATION ───
  const playReadyBeep = useCallback(() => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const playTone = (freq: number, start: number, dur: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = freq;
        osc.type = "sine";
        gain.gain.setValueAtTime(0.4, ctx.currentTime + start);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + start + dur);
        osc.start(ctx.currentTime + start);
        osc.stop(ctx.currentTime + start + dur);
      };
      // Cheerful ascending chime
      playTone(659, 0, 0.2);
      playTone(784, 0.2, 0.2);
      playTone(988, 0.4, 0.3);
      playTone(1319, 0.7, 0.4);
    } catch (e) {
      console.warn("Could not play ready beep", e);
    }
  }, []);

  useEffect(() => {
    if (!guest) return;
    const readyOrders = tableOrders.filter((o) => o.status === "pronto");
    
    if (isInitialOrderLoad.current) {
      knownReadyOrderIds.current = new Set(readyOrders.map((o) => o.id));
      isInitialOrderLoad.current = false;
      return;
    }

    const newReadyOrders = readyOrders.filter((o) => !knownReadyOrderIds.current.has(o.id));
    
    if (newReadyOrders.length > 0) {
      playReadyBeep();
      const latest = newReadyOrders[0];
      setReadyAlert({ orderNumber: latest.order_number, orderId: latest.id });
      toast.success(`🍽️ Pedido #${latest.order_number} está PRONTO!`, { duration: 10000 });
      
      // Try vibration API for mobile
      if (navigator.vibrate) {
        navigator.vibrate([200, 100, 200, 100, 400]);
      }
    }

    knownReadyOrderIds.current = new Set(readyOrders.map((o) => o.id));
  }, [tableOrders, guest, playReadyBeep]);


  // Table info comes from a lookup limited to this table; refreshed periodically
  useEffect(() => {
    if (!tableKey) return;
    const loadTable = () =>
      supabase.rpc("get_table_public", { _id: tableKey }).then(({ data: raw }) => {
        const data = raw as ({ id: string; qr_token: string; name: string; status: string; tenant_id?: string } & StoreInfo) | null;
        if (data) {
          setStore(data);
          setTableId(data.id);
          setQrToken(data.qr_token);
          setTableTenantId(data.tenant_id ?? null);
          setTableName(data.name);
          setTableStatus(data.status);
        }
      });
    loadTable();
    const interval = setInterval(loadTable, 15000);
    return () => clearInterval(interval);
  }, [tableKey]);

  // Check existing session
  useEffect(() => {
    const token = localStorage.getItem(SESSION_KEY);
    if (!token || !tableId) return;
    supabase
      .rpc("guest_by_token", { _token: token, _table_id: tableId })
      .then(({ data: raw }) => {
        const data = raw as GuestInfo | null;
        if (data) {
          setGuest({
            id: data.id,
            session_token: data.session_token,
            name: data.name,
            phone: data.phone,
          });
          setScreen("menu");
        }
      });
  }, [tableId]);

  // Load table orders
  const loadOrders = useCallback(async () => {
    if (!qrToken) return;
    // Só os pedidos desta mesa, pela consulta controlada do QR Code
    const { data } = await supabase.rpc("get_qr_orders", { _qr_token: qrToken });
    if (data) setTableOrders(data as unknown as OrderWithItems[]);
  }, [qrToken]);

  useEffect(() => {
    loadOrders();
    const interval = setInterval(loadOrders, 10000);
    return () => clearInterval(interval);
  }, [loadOrders]);

  // Check for active waiter call
  const checkActiveCall = useCallback(async () => {
    if (!qrToken) return;
    // Só o chamado desta mesa, pela consulta controlada do QR Code
    const { data, error } = await supabase.rpc("get_qr_waiter_call", { _qr_token: qrToken });
    if (!error) setActiveCall((data as string | null) ?? null);
  }, [qrToken]);

  // O cliente não tem acesso direto aos chamados: confere de tempos em tempos
  useEffect(() => {
    checkActiveCall();
    const interval = setInterval(checkActiveCall, 10000);
    return () => clearInterval(interval);
  }, [checkActiveCall]);

  const handleIdentify = async () => {
    if (!guestName.trim()) {
      toast.error("Informe seu nome");
      return;
    }
    if (!guestPhone.trim()) {
      toast.error("Informe seu celular");
      return;
    }
    if (!tableId) return;
    setIdentifying(true);
    try {
      const { data: raw, error } = await supabase.rpc("guest_join", {
        _table_id: tableId,
        _name: guestName.trim(),
        _phone: guestPhone.trim(),
      });
      const data = raw as GuestInfo | null;
      if (error || !data) throw error ?? new Error("guest_join failed");
      localStorage.setItem(SESSION_KEY, data.session_token);
      setGuest({
        id: data.id,
        session_token: data.session_token,
        name: data.name,
        phone: data.phone,
      });
      setScreen("menu");
      toast.success(`Bem-vindo(a), ${data.name}! 🏖️`);
    } catch {
      toast.error("Erro ao se identificar");
    } finally {
      setIdentifying(false);
    }
  };

  const availableItems = useMemo(() => menuItems.filter((i) => i.available && i.category_active), [menuItems]);

  const categories = useMemo(() => {
    const cats = [...new Set(availableItems.map((i) => i.category))].sort();
    return ["todos", ...cats];
  }, [availableItems]);

  const filteredItems = useMemo(() => {
    let items = availableItems;
    if (selectedCategory !== "todos") items = items.filter((i) => i.category === selectedCategory);
    if (search.trim()) {
      const q = search.toLowerCase();
      items = items.filter((i) => i.name.toLowerCase().includes(q));
    }
    return items;
  }, [availableItems, selectedCategory, search]);

  const cartTotal = cart.reduce((s, c) => s + c.price * c.quantity, 0);
  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);
  const hasBillableOrders = tableOrders.some((order) => order.status !== "cancelado");
  const billShortcutOffsetClass =
    screen === "menu" && cartCount > 0 && !cartOpen ? "bottom-24" : "bottom-4";

  const addToCart = (item: { id: string; name: string; price: number; image?: string | null }) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (existing) return prev.map((c) => (c.id === item.id ? { ...c, quantity: c.quantity + 1 } : c));
      return [...prev, { ...item, quantity: 1 }];
    });
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => {
      const ex = prev.find((c) => c.id === id);
      if (ex && ex.quantity > 1) return prev.map((c) => (c.id === id ? { ...c, quantity: c.quantity - 1 } : c));
      return prev.filter((c) => c.id !== id);
    });
  };

  const handleSendOrder = async () => {
    if (cart.length === 0 || !guest || !tableName || !qrToken) return;
    if (isClosed) { toast.error("Estabelecimento fechado. Não é possível enviar pedidos agora."); return; }
    setSending(true);
    try {
      const items = cart.map(customerOrderItem);
      // Reenviar o mesmo pedido (conexão caiu) não lança outro na cozinha
      const { data, error } = await supabase.rpc("submit_qr_order", {
        _qr_token: qrToken,
        _items: items,
        _client_request_id: requestIds.current.get(orderSignature(qrToken, items)),
        _guest_token: guest.session_token,
      });
      if (error) throw error;
      requestIds.current.reset();
      const newOrder = data as { id: string; order_number: number };

      toast.success(`Pedido #${newOrder.order_number} enviado! 🎉`);
      setCart([]);
      setCartOpen(false);
      loadOrders();
    } catch (error) {
      toast.error(orderBlockMessage(error) ?? "Erro ao enviar pedido");
    } finally {
      setSending(false);
    }
  };

  const handleCallWaiter = async () => {
    if (!qrToken || !guest || activeCall) return;
    setCallingWaiter(true);
    try {
      // O chamado é criado para esta mesa, com o garçom dela, a partir do QR Code
      const { data, error } = await supabase.rpc("qr_call_waiter", {
        _qr_token: qrToken,
        _guest_token: guest.session_token,
      });
      if (error || !data) throw error ?? new Error("qr_call_waiter failed");
      setActiveCall(data as string);
      toast.success("Garçom chamado! Aguarde... 🙋");
    } catch {
      toast.error("Erro ao chamar garçom");
    } finally {
      setCallingWaiter(false);
    }
  };

  const handleCancelCall = async () => {
    if (!activeCall || !qrToken || !guest) return;
    try {
      const { data: ok, error } = await supabase.rpc("qr_cancel_waiter_call", {
        _qr_token: qrToken,
        _guest_token: guest.session_token,
      });
      if (error || !ok) throw error ?? new Error("qr_cancel_waiter_call failed");
      setActiveCall(null);
      toast.info("Chamado cancelado");
    } catch {
      toast.error("Erro ao cancelar chamado");
    }
  };

  // ─── IDENTIFY SCREEN ───
  if (screen === "identify") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="w-full max-w-sm space-y-6">
          <div className="text-center space-y-2">
            <Waves className="h-10 w-10 text-primary mx-auto" />
            <h1 className="text-2xl font-bold text-foreground">🏖️ BeachServe</h1>
            {tableName && (
              <p className="text-lg font-semibold text-primary">{tableName}</p>
            )}
            <p className="text-muted-foreground text-sm">Identifique-se para fazer pedidos</p>
          </div>

          <div className="bg-card rounded-2xl border border-border p-6 space-y-4">
            <div className="space-y-1">
              <label className="text-sm font-medium text-foreground flex items-center gap-2">
                <User className="h-4 w-4 text-muted-foreground" />
                Seu nome
              </label>
              <Input
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Ex: João"
                maxLength={100}
                className="h-12 text-base"
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium text-foreground flex items-center gap-2">
                <Phone className="h-4 w-4 text-muted-foreground" />
                Seu celular
              </label>
              <Input
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                placeholder="(00) 00000-0000"
                maxLength={20}
                type="tel"
                className="h-12 text-base"
              />
            </div>
            <Button
              onClick={handleIdentify}
              disabled={identifying}
              className="w-full h-12 text-base gap-2"
            >
              {identifying ? "Entrando..." : "Entrar na mesa"}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ─── MENU / ORDERS SCREEN ───
  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <div className="sticky top-0 z-30 bg-primary text-primary-foreground px-4 py-3 safe-top">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-base font-bold flex items-center gap-2">
              {store?.logo_url ? <img src={store.logo_url} alt="" className="h-6 w-6 rounded-md object-cover" /> : "🏖️"}
              {tableName || store?.tenant_name || "BeachServe"}
            </h1>
            <p className="text-xs opacity-80">Olá, {guest?.name} 👋</p>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <Button
              size="sm"
              variant={screen === "menu" ? "secondary" : "ghost"}
              className={cn(
                "text-xs h-8 shrink-0",
                screen === "menu"
                  ? "bg-primary-foreground text-primary"
                  : "text-primary-foreground hover:bg-primary-foreground/10"
              )}
              onClick={() => setScreen("menu")}
            >
              Cardápio
            </Button>
            <Button
              size="sm"
              variant={screen === "pedidos" ? "secondary" : "ghost"}
              className={cn(
                "text-xs h-8 gap-1 shrink-0",
                screen === "pedidos"
                  ? "bg-primary-foreground text-primary"
                  : "text-primary-foreground hover:bg-primary-foreground/10"
              )}
              onClick={() => {
                setScreen("pedidos");
                loadOrders();
              }}
            >
              <ClipboardList className="h-3 w-3" />
              Pedidos
            </Button>
            <Button
              size="sm"
              variant={screen === "orders" ? "secondary" : "ghost"}
              className={cn(
                "text-xs h-8 gap-1 shrink-0",
                screen === "orders"
                  ? "bg-primary-foreground text-primary"
                  : "text-primary-foreground hover:bg-primary-foreground/10"
              )}
              onClick={() => {
                setScreen("orders");
                loadOrders();
              }}
            >
              <Receipt className="h-3 w-3" />
              Conta
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="text-primary-foreground hover:bg-primary-foreground/10 h-8 w-8 shrink-0"
              onClick={() => {
                localStorage.removeItem(SESSION_KEY);
                setGuest(null);
                setCart([]);
                setCartOpen(false);
                setTableOrders([]);
                setScreen("identify");
                setGuestName("");
                setGuestPhone("");
                toast.info("Você saiu da mesa. Escaneie o QR Code para voltar.");
              }}
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Call Waiter Banner */}
      <div className="px-4 pt-3">
        {activeCall ? (
          <div className="flex items-center justify-between bg-accent/20 border border-accent rounded-xl px-4 py-3">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-accent animate-pulse" />
              <span className="text-sm font-medium text-foreground">Garçom a caminho...</span>
            </div>
            <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" onClick={handleCancelCall}>
              Cancelar
            </Button>
          </div>
        ) : (
          <Button
            variant="outline"
            className="w-full h-11 gap-2 border-accent text-accent hover:bg-accent/10"
            onClick={handleCallWaiter}
            disabled={callingWaiter}
          >
            <Bell className="h-4 w-4" />
            {callingWaiter ? "Chamando..." : "Chamar Garçom 🙋"}
          </Button>
        )}
      </div>

      {/* Ready Order Alert Banner */}
      <AnimatePresence>
        {readyAlert && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="mx-4 mt-3"
          >
            <div className="relative flex items-center gap-3 bg-emerald-500/15 border-2 border-emerald-500/40 rounded-2xl px-4 py-4 animate-pulse">
              <div className="flex items-center justify-center w-12 h-12 rounded-full bg-emerald-500/20 shrink-0">
                <UtensilsCrossed className="h-6 w-6 text-emerald-600 animate-bounce" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-foreground">
                  🍽️ Pedido #{readyAlert.orderNumber} está PRONTO!
                </p>
              </div>
              <button
                onClick={() => setReadyAlert(null)}
                className="p-1.5 rounded-full hover:bg-secondary transition shrink-0"
              >
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {screen !== "orders" && hasBillableOrders && (
        <div className={cn("fixed left-4 right-4 z-40", billShortcutOffsetClass)}>
          <Button
            size="lg"
            className="w-full h-14 justify-between rounded-2xl shadow-xl"
            onClick={() => {
              setScreen("orders");
              loadOrders();
            }}
          >
            <span className="flex items-center gap-2">
              <Receipt className="h-5 w-5" />
              Fechar conta
            </span>
            <span className="text-xs font-medium opacity-90">Ver e pagar</span>
          </Button>
        </div>
      )}

      {isClosed && (
        <div className="px-4 pt-3">
          <ClosedNotice />
        </div>
      )}

      {screen === "menu" && (
        <>
          {store && (
            <div className="px-4 pt-3">
              <StoreBanner
                name={store.tenant_name ?? ""}
                bannerUrl={store.banner_url}
                description={store.description}
                prepTimeMinutes={store.prep_time_minutes}
              />
            </div>
          )}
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
                {cat === "todos" ? "🏖️ Todos" : categoryLabels[cat] || cat}
              </Button>
            ))}
          </div>

          {/* Products */}
          <div className="flex-1 overflow-y-auto px-4 pb-24">
            <div className="grid grid-cols-2 gap-3">
              {filteredItems.map((item) => {
                const inCart = cart.find((c) => c.id === item.id);
                const qty = inCart?.quantity ?? 0;
                return (
                  <div
                    key={item.id}
                    className={cn(
                      "rounded-xl overflow-hidden border-2 transition-all",
                      qty > 0 ? "border-primary bg-primary/5" : "border-border bg-card"
                    )}
                  >
                    {item.image && (
                      <img src={item.image} alt={item.name} className="w-full h-24 object-cover" />
                    )}
                    <div className="p-3">
                      <p className="text-sm font-medium text-foreground line-clamp-2">{item.name}</p>
                      {item.description && (
                        <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">{item.description}</p>
                      )}
                      <p className="text-primary font-bold text-sm mt-1">R$ {Number(item.price).toFixed(2)}</p>
                      <div className="mt-2">
                        {qty === 0 ? (
                          <Button
                            size="sm"
                            className="w-full h-8 text-xs gap-1"
                            onClick={() =>
                              addToCart({ id: item.id, name: item.name, price: Number(item.price), image: item.image })
                            }
                          >
                            <Plus className="h-3 w-3" /> Adicionar
                          </Button>
                        ) : (
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => removeFromCart(item.id)}
                              className="w-7 h-7 rounded-full bg-secondary flex items-center justify-center text-foreground"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="font-bold text-sm text-foreground w-5 text-center">{qty}</span>
                            <button
                              onClick={() =>
                                addToCart({ id: item.id, name: item.name, price: Number(item.price), image: item.image })
                              }
                              className="w-7 h-7 rounded-full bg-primary flex items-center justify-center text-primary-foreground"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Floating cart bar */}
          {cartCount > 0 && !cartOpen && (
            <motion.div
              initial={{ y: 100 }}
              animate={{ y: 0 }}
              className="fixed bottom-0 left-0 right-0 z-40 p-4"
            >
              <button
                onClick={() => setCartOpen(true)}
                className="w-full flex items-center justify-between bg-primary text-primary-foreground rounded-2xl px-6 py-4 shadow-xl"
              >
                <div className="flex items-center gap-3">
                  <ShoppingCart className="h-5 w-5" />
                  <span className="font-semibold">{cartCount} {cartCount === 1 ? "item" : "itens"}</span>
                </div>
                <span className="font-bold text-lg">R$ {cartTotal.toFixed(2)}</span>
              </button>
            </motion.div>
          )}

          {/* Cart drawer */}
          <AnimatePresence>
            {cartOpen && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 0.5 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 bg-black z-40"
                  onClick={() => setCartOpen(false)}
                />
                <motion.div
                  initial={{ y: "100%" }}
                  animate={{ y: 0 }}
                  exit={{ y: "100%" }}
                  transition={{ type: "spring", damping: 25, stiffness: 300 }}
                  className="fixed bottom-0 left-0 right-0 z-50 bg-card rounded-t-3xl max-h-[80vh] flex flex-col shadow-2xl"
                >
                  <div className="flex items-center justify-between p-4 border-b border-border">
                    <h2 className="text-lg font-bold text-foreground">Seu Pedido</h2>
                    <button onClick={() => setCartOpen(false)} className="p-2 rounded-full hover:bg-secondary">
                      <X className="h-5 w-5 text-muted-foreground" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {cart.map((c) => (
                      <div key={c.id} className="flex items-center gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">{c.name}</p>
                          <p className="text-xs text-muted-foreground">
                            R$ {(c.price * c.quantity).toFixed(2)}
                          </p>
                          <MeatDonenessSelect enabled={!!menuItems.find(item => item.id === c.id)?.allows_meat_doneness} name={c.name} value={c.doneness} quantity={c.quantity} onChange={doneness => setCart(prev => prev.map(item => item.id === c.id ? { ...item, doneness } : item))} />
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => removeFromCart(c.id)}
                            className="w-7 h-7 rounded-full bg-secondary flex items-center justify-center"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="text-sm font-bold w-5 text-center">{c.quantity}</span>
                          <button
                            onClick={() => addToCart(c)}
                            className="w-7 h-7 rounded-full bg-primary flex items-center justify-center text-primary-foreground"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            onClick={() => setCart((p) => p.filter((x) => x.id !== c.id))}
                            className="w-7 h-7 rounded-full flex items-center justify-center text-destructive"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="p-4 border-t border-border space-y-3">
                    <div className="flex justify-between text-foreground">
                      <span className="font-bold">Total</span>
                      <span className="font-bold text-lg">R$ {cartTotal.toFixed(2)}</span>
                    </div>
                    <Button
                      className="w-full h-12 text-base gap-2"
                      onClick={handleSendOrder}
                      disabled={sending || isClosed}
                    >
                      <Send className="h-4 w-4" />
                      {isClosed ? "Estabelecimento fechado" : sending ? "Enviando..." : "Enviar Pedido"}
                    </Button>
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </>
      )}

      {screen === "pedidos" && (
        <div className="flex-1 overflow-y-auto p-4 pb-24 space-y-4">
          {tableOrders.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <ClipboardList className="h-10 w-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm font-medium">Nenhum pedido ainda</p>
              <p className="text-xs mt-1">Faça seu primeiro pedido no cardápio!</p>
            </div>
          ) : (
            tableOrders.map((order) => {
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
                  {guest && tableId && (cancellations.some((r) => r.order_id === order.id) || canRequestOrderCancellation(order, guest.id)) && (
                    <GuestOrderCancellation tableId={tableId} token={guest.session_token} orderId={order.id} orderNumber={order.order_number} request={cancellations.find((r) => r.order_id === order.id)} onRefresh={loadOrders} />
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {screen === "orders" && guest && tableId && (
        <ContaScreen
          tableId={tableId}
          qrToken={qrToken}
          serviceFeePercent={store?.service_fee_percent ?? 0}
          tableName={tableName}
          guest={guest}
          tableOrders={tableOrders}
          onRefresh={loadOrders}
        />
      )}
    </div>
  );
}
