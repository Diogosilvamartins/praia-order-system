import { supabase } from "@/integrations/supabase/client";
import { usePaymentMethods } from "@/hooks/use-payment-methods";
import { useTenant } from "@/hooks/useTenant";
import { useState, useMemo, useRef, useCallback } from "react";
import { useMenuItems, DbMenuItem } from "@/hooks/use-menu-items";
import { useOrders } from "@/hooks/use-orders";
import { useCashSession } from "@/hooks/use-cash-session";
import { useTables } from "@/hooks/use-tables";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Search, Plus, Minus, Trash2, ShoppingCart, CreditCard, ChefHat, Armchair } from "lucide-react";
import { cn } from "@/lib/utils";
import { printReceipt, printKitchenOrder } from "./printReceipt";
import { invokeMp, type CardCharge, type CardData, type CardResult, type PixCharge } from "@/lib/mercadopago";
import { MercadoPagoCardDialog } from "@/components/MercadoPagoCardDialog";
import { MercadoPagoPixDialog } from "@/components/MercadoPagoPixDialog";

type CartItem = {
  menuItem: DbMenuItem;
  quantity: number;
  notes?: string;
};

const MP_FN = "mp-create-order-payment";

const allPaymentMethods = [
  { key: "dinheiro", label: "💵 Dinheiro", needs: "cash" },
  { key: "pix", label: "📱 Pix", needs: "pix" },
  { key: "credito", label: "💳 Crédito", needs: "card" },
  { key: "debito", label: "💳 Débito", needs: "card" },
] as const;

export function PDVSaleScreen() {
  const { menuItems, categoryLabels, isLoading } = useMenuItems();
  const { tenantId, activeTenant } = useTenant();
  const { addOrder } = useOrders();
  const { activeSession, addMovement } = useCashSession();
  const { tables, updateTable } = useTables();
  const freeTables = useMemo(() => tables.filter((t) => t.status === "free"), [tables]);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("todos");
  const [tableName, setTableName] = useState("");
  const payments = usePaymentMethods();
  const paymentMethods = allPaymentMethods.filter((pm) => payments[pm.needs]);
  const [chosenMethod, setPaymentMethod] = useState("dinheiro");
  // Só vale um meio que o estabelecimento aceita
  const paymentMethod = paymentMethods.some((pm) => pm.key === chosenMethod) ? chosenMethod : paymentMethods[0]?.key ?? "";
  const [amountPaid, setAmountPaid] = useState("");
  const [processing, setProcessing] = useState(false);
  // Pix pelo Mercado Pago: QR Code na tela, acompanhado até ser pago.
  const [pix, setPix] = useState<PixCharge | null>(null);
  // Cartão pelo Mercado Pago: formulário na tela; a venda só é registrada quando o pagamento é aprovado.
  const [card, setCard] = useState<CardCharge | null>(null);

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
    if (selectedCategory !== "todos") {
      items = items.filter((i) => i.category === selectedCategory);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      items = items.filter((i) => i.name.toLowerCase().includes(q));
    }
    return items;
  }, [availableItems, selectedCategory, search]);

  const cartTotal = cart.reduce((sum, c) => sum + c.menuItem.price * c.quantity, 0);
  const change = paymentMethod === "dinheiro" ? Math.max(0, Number(amountPaid) - cartTotal) : 0;

  const addToCart = (item: DbMenuItem) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.menuItem.id === item.id);
      if (existing) {
        return prev.map((c) =>
          c.menuItem.id === item.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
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

  const removeFromCart = (itemId: string) => {
    setCart((prev) => prev.filter((c) => c.menuItem.id !== itemId));
  };

  const updateNotes = (itemId: string, notes: string) => {
    setCart((prev) =>
      prev.map((c) => (c.menuItem.id === itemId ? { ...c, notes } : c))
    );
  };

  const handleFinalize = async () => {
    if (cart.length === 0) {
      toast.error("Carrinho vazio");
      return;
    }
    if (!tableName.trim()) {
      toast.error("Informe mesa ou identificação");
      return;
    }
    if (!paymentMethod) {
      toast.error("Nenhum meio de pagamento está ativo neste estabelecimento");
      return;
    }
    if (paymentMethod === "dinheiro" && Number(amountPaid) < cartTotal) {
      toast.error("Valor pago insuficiente");
      return;
    }

    // Pix e cartão: gera a cobrança no Mercado Pago e só registra a venda quando ele confirma o pagamento.
    if (paymentMethod === "pix" || paymentMethod === "credito" || paymentMethod === "debito") {
      setProcessing(true);
      try {
        const created = await invokeMp<PixCharge & CardCharge>(MP_FN, {
          action: "create", method: paymentMethod === "pix" ? "pix" : "card", kind: "pdv", tenantId,
          items: cart.map((c) => ({ id: c.menuItem.id, quantity: c.quantity })),
        });
        if (paymentMethod === "pix") setPix(created);
        else setCard(created);
      } catch (e) {
        toast.error((e as Error).message, { duration: 15000 });
      } finally {
        setProcessing(false);
      }
      return;
    }
    await finalizeSale();
  };

  const finalizeSale = async () => {
    setProcessing(true);
    try {
      const newOrder = await addOrder.mutateAsync({
        table_name: tableName.trim(),
        items: cart.map((c) => ({
          menu_item_id: c.menuItem.id,
          quantity: c.quantity,
          unit_price: c.menuItem.price,
          notes: c.notes,
        })),
        order_type: "mesa",
      });
      // A venda do caixa já está paga: grava o meio no pedido para ela não voltar como "a pagar" na conta da mesa
      const { error: paidError } = await supabase.from("orders").update({ payment_method: paymentMethod }).eq("id", newOrder.id);
      if (paidError) throw paidError;

      // Register sale in cash session
      if (activeSession) {
        await addMovement.mutateAsync({
          type: "sale",
          amount: cartTotal,
          payment_method: paymentMethod,
          description: `Pedido #${newOrder.order_number}`,
          order_id: newOrder.id,
        });
      }

      // Print kitchen order (comanda)
      printKitchenOrder({
        orderNumber: newOrder.order_number,
        tableName: tableName.trim(),
        items: cart.map((c) => ({
          name: c.menuItem.name,
          quantity: c.quantity,
          unitPrice: c.menuItem.price,
          notes: c.notes || undefined,
        })),
      });

      // Print client receipt
      printReceipt({
        orderNumber: newOrder.order_number,
        tableName: tableName.trim(),
        items: cart.map((c) => ({
          name: c.menuItem.name,
          quantity: c.quantity,
          unitPrice: c.menuItem.price,
          notes: c.notes || undefined,
        })),
        total: cartTotal,
        paymentMethod,
        amountPaid: paymentMethod === "dinheiro" ? Number(amountPaid) : undefined,
        change: paymentMethod === "dinheiro" ? change : undefined,
        storeName: activeTenant?.name,
        storeDocument: activeTenant?.document || undefined,
      });

      // Update table status to occupied if a registered table was selected
      const selectedTable = tables.find((t) => t.name === tableName.trim());
      if (selectedTable) {
        await updateTable.mutateAsync({
          id: selectedTable.id,
          status: "occupied",
          current_order_id: newOrder.id,
        });
      }

      if (change > 0) {
        toast.success(`Venda finalizada! Troco: R$ ${change.toFixed(2)}`);
      } else {
        toast.success("Venda finalizada!");
      }

      setCart([]);
      setTableName("");
      setAmountPaid("");
      setPix(null);
      setCard(null);
    } catch {
      toast.error("Erro ao finalizar venda");
    } finally {
      setProcessing(false);
    }
  };

  // Pix confirmado pelo Mercado Pago: fecha o QR Code e registra a venda.
  const finalizeRef = useRef(finalizeSale);
  finalizeRef.current = finalizeSale;
  const checkPix = useCallback(async (id: string) => {
    const status = await invokeMp<{ paid?: boolean }>(MP_FN, { action: "status", id });
    return !!status.paid;
  }, []);
  const pixPaid = useCallback(() => {
    setPix(null);
    toast.success("Pix recebido!");
    void finalizeRef.current();
  }, []);

  const payCard = useCallback((id: string, data: CardData) => invokeMp<CardResult>(MP_FN, { action: "pay_card", id, card: data }), []);
  const cardPaid = useCallback(() => {
    setCard(null);
    toast.success("Cartão aprovado!");
    void finalizeRef.current();
  }, []);

  if (!activeSession) return null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 h-full">
      {/* Left: Product catalog */}
      <div className="lg:col-span-2 space-y-3">
        {/* Search & categories */}
        <div className="flex gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar produto..."
              className="pl-9"
            />
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <Button
              key={cat}
              size="sm"
              variant={selectedCategory === cat ? "default" : "outline"}
              onClick={() => setSelectedCategory(cat)}
              className="whitespace-nowrap text-xs"
            >
              {cat === "todos" ? "Todos" : categoryLabels[cat] || cat}
            </Button>
          ))}
        </div>

        {/* Products grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-[calc(100vh-300px)] overflow-y-auto pr-1">
          {isLoading ? (
            <p className="text-muted-foreground col-span-full text-center py-10">Carregando...</p>
          ) : filteredItems.length === 0 ? (
            <p className="text-muted-foreground col-span-full text-center py-10">Nenhum item encontrado</p>
          ) : (
            filteredItems.map((item) => (
              <button
                key={item.id}
                onClick={() => addToCart(item)}
                className="glass rounded-xl p-3 text-left hover:ring-2 hover:ring-primary/30 transition group"
              >
                {item.image && (
                  <img
                    src={item.image}
                    alt={item.name}
                    className="w-full h-20 object-cover rounded-lg mb-2"
                  />
                )}
                <p className="text-sm font-medium text-foreground truncate">{item.name}</p>
                <p className="text-primary font-bold text-sm">R$ {item.price.toFixed(2)}</p>
                {cart.find((c) => c.menuItem.id === item.id) && (
                  <Badge variant="secondary" className="mt-1 text-xs">
                    {cart.find((c) => c.menuItem.id === item.id)!.quantity}x
                  </Badge>
                )}
              </button>
            ))
          )}
        </div>
      </div>

      {/* Right: Cart & payment */}
      <div className="glass rounded-2xl p-4 flex flex-col h-full max-h-[calc(100vh-200px)]">
        <h2 className="font-semibold text-foreground flex items-center gap-2 mb-3">
          <ShoppingCart className="h-4 w-4" /> Carrinho
        </h2>

        {/* Table selector */}
        {freeTables.length > 0 ? (
          <div className="mb-3 space-y-2">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {freeTables.map((t) => (
                <Button
                  key={t.id}
                  size="sm"
                  variant={tableName === t.name ? "default" : "outline"}
                  onClick={() => setTableName(t.name)}
                  className="whitespace-nowrap text-xs gap-1.5"
                >
                  <Armchair className="h-3 w-3" />
                  {t.name}
                </Button>
              ))}
              <Button
                size="sm"
                variant={!freeTables.find((t) => t.name === tableName) && tableName ? "default" : "outline"}
                onClick={() => setTableName("")}
                className="whitespace-nowrap text-xs"
              >
                Outro
              </Button>
            </div>
            {!freeTables.find((t) => t.name === tableName) && (
              <Input
                value={tableName}
                onChange={(e) => setTableName(e.target.value)}
                placeholder="Identificação (ex: Balcão, Viagem)"
                className="text-sm"
              />
            )}
          </div>
        ) : (
          <Input
            value={tableName}
            onChange={(e) => setTableName(e.target.value)}
            placeholder="Mesa ou identificação"
            className="mb-3"
          />
        )}

        {/* Cart items */}
        <div className="flex-1 overflow-y-auto space-y-2 mb-3">
          {cart.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground py-8">
              Toque nos produtos para adicionar
            </p>
          ) : (
            cart.map((c) => (
              <div key={c.menuItem.id} className="p-2 rounded-lg bg-secondary/50 space-y-1">
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{c.menuItem.name}</p>
                    <p className="text-xs text-muted-foreground">
                      R$ {c.menuItem.price.toFixed(2)} × {c.quantity} ={" "}
                      <strong>R$ {(c.menuItem.price * c.quantity).toFixed(2)}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => updateQuantity(c.menuItem.id, -1)}>
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="text-sm font-bold w-6 text-center">{c.quantity}</span>
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => updateQuantity(c.menuItem.id, 1)}>
                      <Plus className="h-3 w-3" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => removeFromCart(c.menuItem.id)}>
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
                <input
                  type="text"
                  value={c.notes || ""}
                  onChange={(e) => updateNotes(c.menuItem.id, e.target.value)}
                  placeholder="Obs: sem cebola, bem passado..."
                  className="w-full text-xs px-2 py-1 rounded-md bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
                />
              </div>
            ))
          )}
        </div>

        {/* Payment */}
        {cart.length > 0 && (
          <div className="space-y-3 border-t border-border pt-3">
            <div className="flex justify-between text-lg font-bold text-foreground">
              <span>Total</span>
              <span>R$ {cartTotal.toFixed(2)}</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {paymentMethods.map((pm) => (
                <Button
                  key={pm.key}
                  size="sm"
                  variant={paymentMethod === pm.key ? "default" : "outline"}
                  onClick={() => setPaymentMethod(pm.key)}
                  className="text-xs"
                >
                  {pm.label}
                </Button>
              ))}
            </div>

            {paymentMethod === "dinheiro" && (
              <div className="space-y-1">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  placeholder="Valor recebido"
                />
                {Number(amountPaid) > 0 && (
                  <p className="text-sm font-medium text-primary">
                    Troco: R$ {change.toFixed(2)}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                className="gap-2 h-12"
                onClick={() => {
                  if (cart.length === 0) { toast.error("Carrinho vazio"); return; }
                  if (!tableName.trim()) { toast.error("Informe mesa ou identificação"); return; }
                  printKitchenOrder({
                    orderNumber: 0,
                    tableName: tableName.trim(),
                    items: cart.map((c) => ({
                      name: c.menuItem.name,
                      quantity: c.quantity,
                      unitPrice: c.menuItem.price,
                      notes: c.notes || undefined,
                    })),
                  });
                  toast.success("Comanda enviada para impressão!");
                }}
              >
                <ChefHat className="h-4 w-4" />
                Comanda
              </Button>
              <Button
                className="gap-2 h-12"
                onClick={handleFinalize}
                disabled={processing}
              >
                <CreditCard className="h-4 w-4" />
                {processing ? "Processando..." : "Finalizar"}
              </Button>
            </div>
          </div>
        )}
      </div>

      <MercadoPagoPixDialog charge={pix} check={checkPix} onPaid={pixPaid} onClose={() => setPix(null)} />
      <MercadoPagoCardDialog charge={card} pay={payCard} onPaid={cardPaid} onClose={() => setCard(null)} />
    </div>
  );
}
