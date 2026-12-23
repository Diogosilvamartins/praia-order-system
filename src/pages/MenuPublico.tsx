import { openPayTab, goToPay, closePayTab } from "@/lib/pay-tab";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useMenuItems } from "@/hooks/use-menu-items";
import { useAppSettings } from "@/hooks/use-app-settings";
import { usePaymentMethods } from "@/hooks/use-payment-methods";
import { useMercadoPagoOnline } from "@/hooks/use-mercadopago";
import { MercadoPagoOrderPay } from "@/components/MercadoPagoOrderPay";
import { useBrandColor } from "@/hooks/use-brand-color";
import { StoreBanner, ClosedNotice, EventsStrip } from "@/components/menu/StoreInfo";
import { usePublicEvents } from "@/hooks/use-events";
import { missingForMinimum, orderBlockMessage } from "@/lib/order-rules";
import { usePublicTenant } from "@/hooks/useTenant";
import { createRequestIdTracker, orderSignature } from "@/lib/request-id";
import { MENU_PATH_KEY } from "@/lib/pay-tab";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { Search, Plus, Minus, ShoppingCart, X, Send, Trash2, MapPin, Store, CreditCard, Copy, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { startPix } from "@/lib/pix";
import { useNavigate, useParams } from "react-router-dom";

type CategoryFilter = string;

type CartItem = {
  id: string;
  name: string;
  price: number;
  quantity: number;
};

type OrderType = "mesa" | "delivery";

export default function MenuPublico() {
  const { menuItems, isLoading } = useMenuItems();
  const categories = [
    { key: "todos", label: "Todos", emoji: "🏖️" },
    ...[...new Map(menuItems.filter((mi) => mi.available && mi.category_active).map((mi) => [mi.category, mi.category_emoji])).entries()]
      .map(([name, emoji]) => ({ key: name, label: name, emoji })),
  ];
  const { getSetting } = useAppSettings();
  const payments = usePaymentMethods();
  const mercadoPagoOnline = useMercadoPagoOnline();
  const { slug } = useParams<{ slug: string }>();
  const { publicTenant, isLoading: tenantLoading } = usePublicTenant(slug);
  useBrandColor(publicTenant?.primary_color);
  const publicEvents = usePublicEvents(publicTenant?.id);
  const isClosed = !!publicTenant && !publicTenant.open_now;
  const requestIds = useRef(createRequestIdTracker());
  // As telas de confirmação voltam para o cardápio deste estabelecimento
  const menuPath = publicTenant ? `/menu/${publicTenant.slug}` : "/menu";
  useEffect(() => {
    if (publicTenant) localStorage.setItem(MENU_PATH_KEY, menuPath);
  }, [publicTenant, menuPath]);
  const navigate = useNavigate();

  const [activeCategory, setActiveCategory] = useState<CategoryFilter>("todos");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [whatsappLink, setWhatsappLink] = useState<string | null>(null);
  const [whatsappMessage, setWhatsappMessage] = useState<string>("");
  const [sending, setSending] = useState(false);
  const [payingOnline, setPayingOnline] = useState(false);

  // Order type & customer info
  const [orderType, setOrderType] = useState<OrderType>("mesa");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerTable, setCustomerTable] = useState("");
  const [deliveryCep, setDeliveryCep] = useState("");
  const [loadingCep, setLoadingCep] = useState(false);
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryNeighborhood, setDeliveryNeighborhood] = useState("");
  const [deliveryCity, setDeliveryCity] = useState("");
  const [deliveryNumber, setDeliveryNumber] = useState("");
  const [deliveryReference, setDeliveryReference] = useState("");

  const handleCepChange = async (rawValue: string) => {
    const digits = rawValue.replace(/\D/g, "").slice(0, 8);
    // Format as 00000-000
    const formatted = digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
    setDeliveryCep(formatted);

    if (digits.length === 8) {
      setLoadingCep(true);
      try {
        const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
        const data = await res.json();
        if (!data.erro) {
          setDeliveryAddress(data.logradouro || "");
          setDeliveryNeighborhood(data.bairro || "");
          setDeliveryCity(`${data.localidade || ""} - ${data.uf || ""}`);
        } else {
          toast.error("CEP não encontrado");
        }
      } catch {
        toast.error("Erro ao buscar CEP");
      } finally {
        setLoadingCep(false);
      }
    }
  };

  const deliveryFee = parseFloat(getSetting("delivery_fee") || "5.00");

  const filtered = menuItems
    .filter((mi) => mi.available && mi.category_active)
    .filter((mi) => {
      const matchCategory = activeCategory === "todos" || mi.category === activeCategory;
      const matchSearch = mi.name.toLowerCase().includes(search.toLowerCase());
      return matchCategory && matchSearch;
    });

  const addToCart = (item: { id: string; name: string; price: number }) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (existing) {
        return prev.map((c) => c.id === item.id ? { ...c, quantity: c.quantity + 1 } : c);
      }
      return [...prev, { ...item, quantity: 1 }];
    });
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.id === id);
      if (existing && existing.quantity > 1) {
        return prev.map((c) => c.id === id ? { ...c, quantity: c.quantity - 1 } : c);
      }
      return prev.filter((c) => c.id !== id);
    });
  };

  const deleteFromCart = (id: string) => {
    setCart((prev) => prev.filter((c) => c.id !== id));
  };

  const totalItems = cart.reduce((sum, c) => sum + c.quantity, 0);
  const subtotal = cart.reduce((sum, c) => sum + c.price * c.quantity, 0);
  const totalPrice = subtotal + (orderType === "delivery" ? deliveryFee : 0);

  // Pedido mínimo vale sobre os itens, sem a taxa de entrega
  const missingMinimum = missingForMinimum(subtotal, publicTenant?.min_order_amount);
  const orderBlocked = isClosed || missingMinimum > 0;

  const getCartItemQty = (id: string) => cart.find((c) => c.id === id)?.quantity ?? 0;

  const handleSubmitOrder = async () => {
    if (cart.length === 0) return;
    if (isClosed) { toast.error("Estabelecimento fechado. Não é possível enviar pedidos agora."); return; }
    if (missingMinimum > 0) { toast.error(`Faltam R$ ${missingMinimum.toFixed(2)} para o pedido mínimo`); return; }

    if (orderType === "delivery") {
      if (!customerName.trim()) { toast.error("Informe seu nome"); return; }
      if (!customerPhone.trim()) { toast.error("Informe seu telefone"); return; }
      if (!deliveryCep.trim() || deliveryCep.replace(/\D/g, "").length < 8) { toast.error("Informe o CEP"); return; }
      if (!deliveryAddress.trim()) { toast.error("Informe o endereço de entrega"); return; }
      if (!deliveryNumber.trim()) { toast.error("Informe o número"); return; }
      if (!deliveryNeighborhood.trim()) { toast.error("Informe o bairro"); return; }
    }

    setSending(true);
    try {
      // Save order to database
      const orderTarget = orderType === "mesa" ? (customerTable || "Não informada") : "Delivery";
      const orderItems = cart.map((c) => ({ menu_item_id: c.id, quantity: c.quantity }));
      // Reenviar o mesmo pedido (conexão caiu) não cria outro
      const { data: placed, error: placeError } = await supabase.rpc("submit_public_order", {
        _slug: slug ?? publicTenant?.slug ?? null,
        _items: orderItems,
        _client_request_id: requestIds.current.get(orderSignature(orderTarget, orderItems)),
        _table_name: orderTarget,
      });
      if (placeError) throw placeError;
      requestIds.current.reset();
      const newOrder = placed as { id: string; order_number: number };

      // Build WhatsApp message
      const whatsappNumber = publicTenant?.phone?.replace(/\D/g, "");
      let message = `🏖️ *Novo Pedido - BeachServe*\n`;
      message += `📦 *Pedido #${newOrder.order_number}*\n\n`;

      if (customerName) message += `👤 *Nome:* ${customerName}\n`;
      if (customerPhone) message += `📞 *Telefone:* ${customerPhone}\n`;

      if (orderType === "mesa") {
        if (customerTable) message += `🪑 *Mesa:* ${customerTable}\n`;
      } else {
        message += `\n🚚 *DELIVERY*\n`;
        message += `📮 *CEP:* ${deliveryCep}\n`;
        message += `📍 *Endereço:* ${deliveryAddress}, ${deliveryNumber}\n`;
        message += `🏘️ *Bairro:* ${deliveryNeighborhood}\n`;
        if (deliveryCity) message += `🏙️ *Cidade:* ${deliveryCity}\n`;
        if (deliveryReference) message += `📌 *Referência:* ${deliveryReference}\n`;
      }

      message += `\n📋 *Itens:*\n`;
      cart.forEach((item) => {
        message += `• ${item.quantity}x ${item.name} — R$ ${(item.price * item.quantity).toFixed(2)}\n`;
      });

      if (orderType === "delivery") {
        message += `\n🚚 *Taxa de entrega:* R$ ${deliveryFee.toFixed(2)}`;
      }
      message += `\n💰 *Total: R$ ${totalPrice.toFixed(2)}*`;
      message += `\n\n🔗 *Acompanhe:* ${window.location.origin}/rastreio/${newOrder.id}`;

      const encoded = encodeURIComponent(message);
      const whatsappUrl = whatsappNumber ? `https://wa.me/${whatsappNumber}?text=${encoded}` : "";

      // Navigate to confirmation page
      const confirmParams = new URLSearchParams({
        pedido: newOrder.id,
        numero: String(newOrder.order_number),
        total: String(totalPrice),
        tipo: orderType,
      });
      if (whatsappUrl) confirmParams.set("whatsapp", whatsappUrl);
      navigate(`/pedido-confirmado?${confirmParams.toString()}`);
    } catch (error) {
      toast.error(orderBlockMessage(error) ?? "Erro ao enviar pedido");
    } finally {
      setSending(false);
    }
  };

  const inputClass = "w-full px-4 py-2.5 rounded-xl bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition";

  if (slug && !tenantLoading && !publicTenant) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6 text-center">
        <div className="space-y-2">
          <h1 className="text-xl font-display font-bold text-foreground">Cardápio não encontrado</h1>
          <p className="text-sm text-muted-foreground">Este estabelecimento não existe ou não está ativo.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-[hsl(var(--ocean-dark))] text-[hsl(var(--primary-foreground))] shadow-lg">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-display font-bold">{publicTenant?.name ?? "🏖️ BeachServe"}</h1>
            <p className="text-sm opacity-80">Cardápio Digital</p>
          </div>
          <button
            onClick={() => setCartOpen(true)}
            aria-label="Abrir carrinho"
            className="relative p-3 rounded-full bg-[hsl(var(--coral))] hover:bg-[hsl(var(--coral-light))] transition-colors"
          >
            <ShoppingCart className="h-5 w-5 text-white" />
            {totalItems > 0 && (
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                className="absolute -top-1 -right-1 bg-[hsl(var(--sun))] text-[hsl(var(--foreground))] text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center"
              >
                {totalItems}
              </motion.span>
            )}
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 pb-28 space-y-5">
        {isClosed && <ClosedNotice />}
        {publicTenant && (
          <StoreBanner
            name={publicTenant.name}
            logoUrl={publicTenant.logo_url}
            bannerUrl={publicTenant.banner_url}
            description={publicTenant.description}
            prepTimeMinutes={publicTenant.prep_time_minutes}
          />
        )}
        <EventsStrip events={publicEvents} />
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Buscar no cardápio..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-3 rounded-2xl bg-card border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition text-base"
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
          {categories.map((cat) => (
            <button
              key={cat.key}
              onClick={() => setActiveCategory(cat.key)}
              className={cn(
                "px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 whitespace-nowrap flex-shrink-0",
                activeCategory === cat.key
                  ? "bg-primary text-primary-foreground shadow-md"
                  : "bg-card text-muted-foreground hover:bg-secondary border border-border"
              )}
            >
              {cat.emoji} {cat.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
          </div>
        ) : (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            key={activeCategory + search}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {filtered.map((menuItem) => {
              const qty = getCartItemQty(menuItem.id);
              return (
                <motion.div
                  key={menuItem.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-card rounded-2xl border border-border hover:shadow-md transition-all duration-200 overflow-hidden"
                >
                  {menuItem.image && (
                    <div className="h-40 w-full overflow-hidden">
                      <img src={menuItem.image} alt={menuItem.name} className="w-full h-full object-cover" />
                    </div>
                  )}
                  <div className="p-4">
                    <div className="flex-1">
                      <h3 className="font-semibold text-foreground">{menuItem.name}</h3>
                      {menuItem.description && (
                        <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{menuItem.description}</p>
                      )}
                    </div>
                    <div className="flex items-center justify-between mt-3">
                      <span className="text-lg font-bold text-accent">
                        R$ {Number(menuItem.price).toFixed(2)}
                      </span>
                      {qty === 0 ? (
                        <Button
                          size="sm"
                          onClick={() => addToCart({ id: menuItem.id, name: menuItem.name, price: Number(menuItem.price) })}
                          className="rounded-full bg-primary hover:bg-primary/90 text-primary-foreground gap-1"
                        >
                          <Plus className="h-4 w-4" /> Adicionar
                        </Button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => removeFromCart(menuItem.id)}
                            className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-foreground hover:bg-muted transition"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="font-bold text-foreground w-5 text-center">{qty}</span>
                          <button
                            onClick={() => addToCart({ id: menuItem.id, name: menuItem.name, price: Number(menuItem.price) })}
                            className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground hover:bg-primary/90 transition"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
            {filtered.length === 0 && (
              <p className="col-span-full text-center text-muted-foreground py-10">Nenhum item encontrado.</p>
            )}
          </motion.div>
        )}
      </main>

      {/* Floating cart bar */}
      {totalItems > 0 && !cartOpen && (
        <motion.div
          initial={{ y: 100 }}
          animate={{ y: 0 }}
          className="fixed bottom-0 left-0 right-0 z-40 p-4"
        >
          <button
            onClick={() => setCartOpen(true)}
            className="w-full max-w-5xl mx-auto flex items-center justify-between bg-primary text-primary-foreground rounded-2xl px-6 py-4 shadow-xl hover:bg-primary/90 transition"
          >
            <div className="flex items-center gap-3">
              <ShoppingCart className="h-5 w-5" />
              <span className="font-semibold">{totalItems} {totalItems === 1 ? "item" : "itens"}</span>
            </div>
            <span className="font-bold text-lg">R$ {subtotal.toFixed(2)}</span>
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
              className="fixed bottom-0 left-0 right-0 z-50 bg-card rounded-t-3xl max-h-[85vh] flex flex-col shadow-2xl"
            >
              <div className="flex items-center justify-between p-5 border-b border-border">
                <h2 className="text-xl font-display font-bold text-foreground">Seu Pedido</h2>
                <button onClick={() => setCartOpen(false)} className="p-2 rounded-full hover:bg-secondary transition">
                  <X className="h-5 w-5 text-muted-foreground" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {cart.length === 0 ? (
                  <p className="text-center text-muted-foreground py-10">Seu carrinho está vazio</p>
                ) : (
                  <>
                    {/* Order type toggle */}
                    <div>
                      <label className="text-sm font-medium text-foreground mb-2 block">Tipo de pedido</label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => setOrderType("mesa")}
                          className={cn(
                            "flex items-center justify-center gap-2 py-3 rounded-xl font-medium transition-all border",
                            orderType === "mesa"
                              ? "bg-primary text-primary-foreground border-primary shadow-md"
                              : "bg-background text-muted-foreground border-border hover:border-primary/50"
                          )}
                        >
                          <Store className="h-4 w-4" /> No local
                        </button>
                        <button
                          onClick={() => setOrderType("delivery")}
                          className={cn(
                            "flex items-center justify-center gap-2 py-3 rounded-xl font-medium transition-all border",
                            orderType === "delivery"
                              ? "bg-primary text-primary-foreground border-primary shadow-md"
                              : "bg-background text-muted-foreground border-border hover:border-primary/50"
                          )}
                        >
                          <MapPin className="h-4 w-4" /> Delivery
                        </button>
                      </div>
                    </div>

                    {/* Customer info */}
                    <div className="space-y-3">
                      <input
                        type="text"
                        placeholder={orderType === "delivery" ? "Seu nome *" : "Seu nome (opcional)"}
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        maxLength={100}
                        className={inputClass}
                      />

                      {orderType === "mesa" ? (
                        <input
                          type="text"
                          placeholder="Número da mesa (opcional)"
                          value={customerTable}
                          onChange={(e) => setCustomerTable(e.target.value)}
                          maxLength={50}
                          className={inputClass}
                        />
                      ) : (
                        <>
                          <input
                            type="text"
                            placeholder="Telefone para contato *"
                            value={customerPhone}
                            onChange={(e) => setCustomerPhone(e.target.value.replace(/[^0-9()-\s]/g, ""))}
                            maxLength={20}
                            className={inputClass}
                          />
                          <div className="relative">
                            <input
                              type="text"
                              placeholder="CEP *"
                              value={deliveryCep}
                              onChange={(e) => handleCepChange(e.target.value)}
                              maxLength={9}
                              className={inputClass}
                            />
                            {loadingCep && (
                              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                                <div className="animate-spin h-4 w-4 border-2 border-primary border-t-transparent rounded-full" />
                              </div>
                            )}
                          </div>
                          <input
                            type="text"
                            placeholder="Rua / Endereço *"
                            value={deliveryAddress}
                            onChange={(e) => setDeliveryAddress(e.target.value)}
                            maxLength={200}
                            className={inputClass}
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              placeholder="Número *"
                              value={deliveryNumber}
                              onChange={(e) => setDeliveryNumber(e.target.value.replace(/[^0-9a-zA-Z\s]/g, ""))}
                              maxLength={10}
                              className={inputClass}
                            />
                            <input
                              type="text"
                              placeholder="Bairro *"
                              value={deliveryNeighborhood}
                              onChange={(e) => setDeliveryNeighborhood(e.target.value)}
                              maxLength={100}
                              className={inputClass}
                            />
                          </div>
                          {deliveryCity && (
                            <input
                              type="text"
                              placeholder="Cidade"
                              value={deliveryCity}
                              readOnly
                              className={`${inputClass} bg-muted cursor-not-allowed`}
                            />
                          )}
                          <input
                            type="text"
                            placeholder="Ponto de referência (opcional)"
                            value={deliveryReference}
                            onChange={(e) => setDeliveryReference(e.target.value)}
                            maxLength={200}
                            className={inputClass}
                          />
                        </>
                      )}
                    </div>

                    {/* Cart items */}
                    <div className="space-y-3">
                      {cart.map((item) => (
                        <div key={item.id} className="flex items-center gap-3 bg-background rounded-xl p-3">
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-foreground truncate">{item.name}</p>
                            <p className="text-sm text-muted-foreground">R$ {item.price.toFixed(2)} un.</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => removeFromCart(item.id)}
                              className="w-7 h-7 rounded-full bg-secondary flex items-center justify-center hover:bg-muted transition"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="font-bold text-foreground w-5 text-center text-sm">{item.quantity}</span>
                            <button
                              onClick={() => addToCart(item)}
                              className="w-7 h-7 rounded-full bg-primary flex items-center justify-center text-primary-foreground hover:bg-primary/90 transition"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                          <p className="font-semibold text-foreground w-20 text-right">R$ {(item.price * item.quantity).toFixed(2)}</p>
                          <button onClick={() => deleteFromCart(item.id)} className="text-destructive hover:text-destructive/80 transition">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {cart.length > 0 && (
                <div className="border-t border-border p-5 space-y-3">
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span className="text-foreground">R$ {subtotal.toFixed(2)}</span>
                  </div>
                  {orderType === "delivery" && (
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-muted-foreground">🚚 Taxa de entrega</span>
                      <span className="text-foreground">R$ {deliveryFee.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center pt-2 border-t border-border">
                    <span className="text-lg font-semibold text-foreground">Total</span>
                    <span className="text-2xl font-bold text-accent">R$ {totalPrice.toFixed(2)}</span>
                  </div>
                  {isClosed && <ClosedNotice />}
                  {!isClosed && missingMinimum > 0 && (
                    <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm font-medium text-destructive">
                      Pedido mínimo de R$ {Number(publicTenant?.min_order_amount ?? 0).toFixed(2)}. Faltam R$ {missingMinimum.toFixed(2)}.
                    </p>
                  )}

                  {whatsappLink ? (
                    <div className="space-y-3">
                      <p className="text-sm text-muted-foreground text-center">
                        ✅ Pedido criado! Envie a mensagem pelo WhatsApp:
                      </p>
                      <a
                        href={whatsappLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full flex items-center justify-center gap-3 bg-[#25D366] hover:bg-[#20bd5a] text-white font-bold py-4 rounded-2xl text-lg transition shadow-lg"
                      >
                        <ExternalLink className="h-5 w-5" />
                        Abrir WhatsApp
                      </a>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(whatsappMessage);
                          toast.success("Mensagem copiada! Cole no WhatsApp.");
                        }}
                        className="w-full flex items-center justify-center gap-3 bg-secondary hover:bg-muted text-foreground font-medium py-3 rounded-2xl transition border border-border"
                      >
                        <Copy className="h-4 w-4" />
                        Copiar mensagem
                      </button>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(whatsappLink);
                          toast.success("Link copiado!");
                        }}
                        className="w-full text-sm text-muted-foreground underline hover:text-foreground transition"
                      >
                        Copiar link do WhatsApp
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <button
                        onClick={handleSubmitOrder}
                        disabled={sending || payingOnline || orderBlocked}
                        className="w-full flex items-center justify-center gap-3 bg-[#25D366] hover:bg-[#20bd5a] text-white font-bold py-4 rounded-2xl text-lg transition shadow-lg disabled:opacity-50"
                      >
                        <Send className="h-5 w-5" />
                        {sending ? "Enviando..." : "Enviar pelo WhatsApp"}
                      </button>
                      {payments.card && <button
                        onClick={async () => {
                          if (cart.length === 0) return;
                          const payTab = openPayTab(true);
                          setPayingOnline(true);
                          try {
                            const { data, error } = await supabase.functions.invoke("create-checkout", {
                              body: {
                                items: cart.map((c) => ({
                                  id: c.id,
                                  name: c.name,
                                  price: c.price,
                                  quantity: c.quantity,
                                })),
                                customerName,
                                customerPhone,
                                tableName: orderType === "mesa" ? (customerTable || "Não informada") : "Delivery",
                                orderType,
                                deliveryAddress,
                                deliveryNeighborhood,
                                deliveryReference,
                                menuPath,
                                ...(publicTenant ? { tenantId: publicTenant.id } : {}),
                              },
                            });
                            if (error) throw error;
                            if (data?.url) {
                              goToPay(payTab, data.url);
                            } else {
                              throw new Error("URL de pagamento não recebida");
                            }
                          } catch (err: any) {
                            closePayTab(payTab);
                            console.error("Checkout error:", err);
                            toast.error("Erro ao iniciar pagamento online");
                          } finally {
                            setPayingOnline(false);
                          }
                        }}
                        disabled={sending || payingOnline || orderBlocked}
                        className="w-full flex items-center justify-center gap-3 bg-primary hover:bg-primary/90 text-primary-foreground font-bold py-4 rounded-2xl text-lg transition shadow-lg disabled:opacity-50"
                      >
                        <CreditCard className="h-5 w-5" />
                        {payingOnline ? "Redirecionando..." : "💳 Pagar Online (Cartão)"}
                      </button>}
                      {payments.pix && (
                        <button
                          onClick={async () => {
                            if (cart.length === 0) return;
                            setPayingOnline(true);
                            await startPix("infinitepay", {
                              action: "checkout",
                              kind: "pedido",
                              ...(publicTenant ? { tenantId: publicTenant.id } : {}),
                              items: cart.map((c) => ({ id: c.id, quantity: c.quantity })),
                              tableName: orderType === "mesa" ? (customerTable || "Não informada") : "Delivery",
                              orderType,
                            }, true);
                            setPayingOnline(false);
                          }}
                          disabled={sending || payingOnline || orderBlocked}
                          className="w-full flex items-center justify-center gap-3 bg-secondary hover:bg-muted text-foreground font-bold py-4 rounded-2xl text-lg transition border border-border disabled:opacity-50"
                        >
                          Pagar com Pix
                        </button>
                      )}
                      {mercadoPagoOnline && (
                        <MercadoPagoOrderPay
                          buttonClassName="w-full h-auto py-4 rounded-2xl text-lg font-bold"
                          disabled={sending || payingOnline || orderBlocked}
                          buildBody={() => cart.length === 0 ? null : {
                            kind: "pedido",
                            ...(publicTenant ? { tenantId: publicTenant.id } : {}),
                            items: cart.map((c) => ({ id: c.id, quantity: c.quantity })),
                            tableName: orderType === "mesa" ? (customerTable || "Não informada") : "Delivery",
                            orderType,
                          }}
                          onPaid={(id) => window.location.assign(`/pagamento-sucesso?mp_ref=${id}`)}
                        />
                      )}
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
