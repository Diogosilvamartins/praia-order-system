import { useState, useMemo, useEffect, useCallback } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import ContaScreen from "@/components/mesa/ContaScreen";
import { useMenuItems } from "@/hooks/use-menu-items";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";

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

type CartItem = {
  id: string;
  name: string;
  price: number;
  quantity: number;
  image?: string | null;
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

type Screen = "identify" | "menu" | "orders";

const SESSION_KEY = "beachserve_guest_token";

export default function MesaCliente() {
  const { tableId } = useParams<{ tableId: string }>();
  const { menuItems } = useMenuItems();

  const [screen, setScreen] = useState<Screen>("identify");
  const [guest, setGuest] = useState<GuestInfo | null>(null);
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [identifying, setIdentifying] = useState(false);

  const [tableName, setTableName] = useState("");
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("todos");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [sending, setSending] = useState(false);

  const [tableOrders, setTableOrders] = useState<OrderWithItems[]>([]);
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);

  // Load table info
  useEffect(() => {
    if (!tableId) return;
    supabase
      .from("tables")
      .select("name")
      .eq("id", tableId)
      .single()
      .then(({ data }) => {
        if (data) setTableName(data.name);
      });
  }, [tableId]);

  // Check existing session
  useEffect(() => {
    const token = localStorage.getItem(SESSION_KEY);
    if (!token || !tableId) return;
    supabase
      .from("table_guests")
      .select("*")
      .eq("session_token", token)
      .eq("table_id", tableId)
      .maybeSingle()
      .then(({ data }) => {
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
    if (!tableName) return;
    const { data } = await supabase
      .from("orders")
      .select("*, order_items(*, menu_items(name))")
      .eq("table_name", tableName)
      .in("status", ["novo", "preparando", "pronto", "entregue"])
      .order("created_at", { ascending: false });
    if (data) setTableOrders(data as OrderWithItems[]);
  }, [tableName]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  // Realtime for orders
  useEffect(() => {
    if (!tableName) return;
    const channel = supabase
      .channel("mesa-cliente-orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
        loadOrders();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "order_items" }, () => {
        loadOrders();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [tableName, loadOrders]);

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
      const { data, error } = await supabase
        .from("table_guests")
        .insert({ table_id: tableId, name: guestName.trim(), phone: guestPhone.trim() })
        .select()
        .single();
      if (error) throw error;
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

  const availableItems = useMemo(() => menuItems.filter((i) => i.available), [menuItems]);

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
    if (cart.length === 0 || !guest || !tableName) return;
    setSending(true);
    try {
      const total = cart.reduce((s, c) => s + c.price * c.quantity, 0);
      const { data: newOrder, error } = await supabase
        .from("orders")
        .insert({ table_name: tableName, total, status: "novo" as const })
        .select()
        .single();
      if (error) throw error;

      const orderItems = cart.map((c) => ({
        order_id: newOrder.id,
        menu_item_id: c.id,
        quantity: c.quantity,
        unit_price: c.price,
        guest_id: guest.id,
      }));
      const { error: itemsErr } = await supabase.from("order_items").insert(orderItems);
      if (itemsErr) throw itemsErr;

      // Update table status
      if (tableId) {
        await supabase
          .from("tables")
          .update({ status: "occupied", current_order_id: newOrder.id })
          .eq("id", tableId);
      }

      toast.success(`Pedido #${newOrder.order_number} enviado! 🎉`);
      setCart([]);
      setCartOpen(false);
      loadOrders();
    } catch {
      toast.error("Erro ao enviar pedido");
    } finally {
      setSending(false);
    }
  };

  // Compute totals for orders screen
  const tableTotal = tableOrders
    .filter((o) => o.status !== "cancelado")
    .reduce((s, o) => s + Number(o.total), 0);

  const myItems = tableOrders
    .filter((o) => o.status !== "cancelado")
    .flatMap((o) => o.order_items.filter((i) => i.guest_id === guest?.id));

  const myTotal = myItems.reduce((s, i) => s + i.unit_price * i.quantity, 0);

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
            <h1 className="text-base font-bold">🏖️ {tableName || "BeachServe"}</h1>
            <p className="text-xs opacity-80">Olá, {guest?.name} 👋</p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={screen === "menu" ? "secondary" : "ghost"}
              className={cn(
                "text-xs h-8",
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
              variant={screen === "orders" ? "secondary" : "ghost"}
              className={cn(
                "text-xs h-8 gap-1",
                screen === "orders"
                  ? "bg-primary-foreground text-primary"
                  : "text-primary-foreground hover:bg-primary-foreground/10"
              )}
              onClick={() => { setScreen("orders"); loadOrders(); }}
            >
              <Receipt className="h-3 w-3" />
              Conta
            </Button>
          </div>
        </div>
      </div>

      {screen === "menu" && (
        <>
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
                      disabled={sending}
                    >
                      <Send className="h-4 w-4" />
                      {sending ? "Enviando..." : "Enviar Pedido"}
                    </Button>
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </>
      )}

      {screen === "orders" && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* My total */}
          <div className="bg-primary/10 rounded-2xl p-4 space-y-2">
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 text-primary" />
              <span className="text-sm font-semibold text-foreground">Meu consumo ({guest?.name})</span>
            </div>
            {myItems.length > 0 ? (
              <>
                <div className="space-y-1">
                  {myItems.map((item) => (
                    <div key={item.id} className="flex justify-between text-sm">
                      <span className="text-foreground">{item.quantity}x {item.menu_items.name}</span>
                      <span className="text-muted-foreground">R$ {(item.unit_price * item.quantity).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between pt-2 border-t border-primary/20">
                  <span className="font-bold text-foreground">Meu total</span>
                  <span className="font-bold text-primary text-lg">R$ {myTotal.toFixed(2)}</span>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Você ainda não fez pedidos</p>
            )}
          </div>

          {/* Table total */}
          <div className="bg-card rounded-2xl border border-border p-4 space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-sm font-semibold text-foreground">Total da Mesa</span>
              <span className="font-bold text-xl text-foreground">R$ {tableTotal.toFixed(2)}</span>
            </div>
          </div>

          {/* Orders list */}
          <h3 className="text-sm font-semibold text-muted-foreground">Pedidos da Mesa</h3>
          {tableOrders.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">Nenhum pedido ainda</p>
          ) : (
            tableOrders.map((order) => (
              <div key={order.id} className="bg-card rounded-xl border border-border overflow-hidden">
                <button
                  onClick={() => setExpandedOrder(expandedOrder === order.id ? null : order.id)}
                  className="w-full flex items-center justify-between p-3 text-left"
                >
                  <div>
                    <span className="text-sm font-bold text-foreground">Pedido #{order.order_number}</span>
                    <div className="flex items-center gap-2 mt-0.5">
                      <Badge
                        variant="secondary"
                        className={cn("text-[10px]", {
                          "bg-blue-100 text-blue-800": order.status === "novo",
                          "bg-amber-100 text-amber-800": order.status === "preparando",
                          "bg-emerald-100 text-emerald-800": order.status === "pronto",
                          "bg-muted text-muted-foreground": order.status === "entregue",
                        })}
                      >
                        {order.status === "novo" && "Novo"}
                        {order.status === "preparando" && "Preparando"}
                        {order.status === "pronto" && "Pronto!"}
                        {order.status === "entregue" && "Entregue"}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        R$ {Number(order.total).toFixed(2)}
                      </span>
                    </div>
                  </div>
                  {expandedOrder === order.id ? (
                    <ChevronUp className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  )}
                </button>
                {expandedOrder === order.id && (
                  <div className="px-3 pb-3 space-y-1 border-t border-border pt-2">
                    {order.order_items.map((item) => (
                      <div key={item.id} className="flex justify-between text-sm">
                        <span className="text-foreground">{item.quantity}x {item.menu_items.name}</span>
                        <span className="text-muted-foreground">
                          R$ {(item.unit_price * item.quantity).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
