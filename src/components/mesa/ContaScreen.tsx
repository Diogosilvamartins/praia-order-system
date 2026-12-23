import { serviceFee } from "@/lib/order-rules";
import { useState, useEffect, useCallback, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  User,
  Users,
  Split,
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Receipt,
  Loader2,
  QrCode,
} from "lucide-react";
import { startPix } from "@/lib/pix";
import { usePaymentMethods } from "@/hooks/use-payment-methods";
import { useMercadoPagoOnline } from "@/hooks/use-mercadopago";
import { MercadoPagoOrderPay } from "@/components/MercadoPagoOrderPay";
import { useTenant } from "@/hooks/useTenant";
import { cn } from "@/lib/utils";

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

type Guest = {
  id: string;
  name: string;
  phone: string;
};

type ItemSplit = {
  order_item_id: string;
  guest_id: string;
};

type Props = {
  tableId: string;
  qrToken: string | null;
  tableName: string;
  guest: { id: string; name: string; phone: string; session_token: string };
  tableOrders: OrderWithItems[];
  /** Taxa de serviço do estabelecimento, em %, somada ao consumo. */
  serviceFeePercent?: number;
  onRefresh: () => void;
};

export default function ContaScreen({ tableId, qrToken, tableName, guest, tableOrders, serviceFeePercent = 0, onRefresh }: Props) {
  const [tableGuests, setTableGuests] = useState<Guest[]>([]);
  const [splits, setSplits] = useState<ItemSplit[]>([]);
  const [splitItemId, setSplitItemId] = useState<string | null>(null);
  const [savingSplit, setSavingSplit] = useState(false);
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  const [requestingBill, setRequestingBill] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);

  // Load guests for this table
  const loadGuests = useCallback(async () => {
    if (!qrToken) return;
    // Só os nomes de quem está nesta mesa, pela consulta controlada do QR Code
    const { data } = await supabase.rpc("get_qr_guests", { _qr_token: qrToken });
    if (data) setTableGuests((data as { id: string; name: string }[]).map((g) => ({ ...g, phone: "" })));
  }, [qrToken]);

  // Load all splits
  const loadSplits = useCallback(async () => {
    if (!qrToken) return;
    const { data } = await supabase.rpc("get_qr_splits", { _qr_token: qrToken });
    if (data) setSplits(data as unknown as ItemSplit[]);
  }, [qrToken, tableOrders]);

  useEffect(() => { loadGuests(); }, [loadGuests]);
  useEffect(() => { loadSplits(); }, [loadSplits]);

  // Atualiza a divisão feita pelos outros clientes da mesa
  useEffect(() => {
    const interval = setInterval(loadSplits, 10000);
    return () => clearInterval(interval);
  }, [loadSplits]);

  // All items from all orders (non-cancelled)
  const allItems = useMemo(
    () => tableOrders.filter((o) => o.status !== "cancelado").flatMap((o) => o.order_items),
    [tableOrders]
  );

  // Get splits for an item
  const getSplitsForItem = useCallback(
    (itemId: string) => splits.filter((s) => s.order_item_id === itemId),
    [splits]
  );

  // Calculate the cost a specific guest owes for an item
  const getItemCostForGuest = useCallback(
    (item: OrderItemWithMenu, guestId: string) => {
      const itemSplits = getSplitsForItem(item.id);
      const itemTotal = item.unit_price * item.quantity;

      if (itemSplits.length > 0) {
        // Item is split among specific guests
        const isIncluded = itemSplits.some((s) => s.guest_id === guestId);
        if (!isIncluded) return 0;
        return itemTotal / itemSplits.length;
      }

      // Not split - belongs to original guest
      if (item.guest_id === guestId) return itemTotal;
      return 0;
    },
    [getSplitsForItem]
  );

  // My total (considering splits)
  const myTotal = useMemo(
    () => allItems.reduce((sum, item) => sum + getItemCostForGuest(item, guest.id), 0),
    [allItems, getItemCostForGuest, guest.id]
  );

  // My items (items I own or share)
  const myItemsWithCost = useMemo(() => {
    return allItems
      .map((item) => {
        const cost = getItemCostForGuest(item, guest.id);
        const itemSplits = getSplitsForItem(item.id);
        return { ...item, myCost: cost, splitCount: itemSplits.length };
      })
      .filter((item) => item.myCost > 0);
  }, [allItems, getItemCostForGuest, getSplitsForItem]);

  const tableTotal = tableOrders
    .filter((o) => o.status !== "cancelado")
    .reduce((s, o) => s + Number(o.total), 0);

  const myFee = serviceFee(myTotal, serviceFeePercent);
  const tableFee = serviceFee(tableTotal, serviceFeePercent);

  const hasItemsToCharge = allItems.length > 0;

  const handleRequestBill = async () => {
    if (!hasItemsToCharge) {
      toast.error("Ainda não há itens para fechar a conta");
      return;
    }

    setRequestingBill(true);
    try {
      const { data: ok, error } = await supabase.rpc("guest_update_table", {
        _token: guest.session_token,
        _table_id: tableId,
        _status: "bill_requested",
      });

      if (error || !ok) throw error ?? new Error("guest_update_table failed");

      toast.success("Conta solicitada! Você já pode pagar online.");
      onRefresh();
    } catch {
      toast.error("Erro ao solicitar conta");
    } finally {
      setRequestingBill(false);
    }
  };

  const { pix: pixEnabled, card: cardEnabled } = usePaymentMethods();
  const mercadoPagoOnline = useMercadoPagoOnline();
  // Conta da mesa pelo Mercado Pago: o valor é calculado no servidor a partir dos pedidos
  const mercadoPagoBody = useCallback(() => {
    const orderIds = [...new Set(allItems.map((i) => i.order_id))];
    return orderIds.length ? { kind: "mesa", orderIds } : null;
  }, [allItems]);
  const { tenantId } = useTenant();
  const [pixLoading, setPixLoading] = useState(false);
  const handlePix = async () => {
    const orderIds = [...new Set(allItems.map((i) => i.order_id))];
    if (!orderIds.length) return toast.error("Ainda não há itens para cobrança");
    setPixLoading(true);
    await startPix("infinitepay", { action: "checkout", kind: "mesa", orderIds });
    setPixLoading(false);
  };

  const handleStripeCheckout = async () => {
    if (!hasItemsToCharge) {
      toast.error("Ainda não há itens para cobrança");
      return;
    }

    const popup = window.open("", "_blank");
    setCheckoutLoading(true);

    try {
      const items = allItems.map((item) => ({
        id: item.menu_item_id,
        name: item.menu_items.name,
        price: item.unit_price,
        quantity: item.quantity,
      }));

      const { data, error } = await supabase.functions.invoke("create-checkout", {
        body: {
          items,
          customerName: guest.name,
          customerPhone: guest.phone,
          tableName,
          orderType: "mesa",
          tenantId,
          tableBill: true,
        },
      });

      if (error) throw error;
      if (!data?.url) throw new Error("URL de checkout não retornada");

      if (popup) {
        popup.location.href = data.url;
      } else {
        window.location.assign(data.url);
      }
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      console.error("Stripe checkout error:", err);
      toast.error("Erro ao abrir pagamento online");
    } finally {
      setCheckoutLoading(false);
    }
  };

  // Handle split toggle
  const handleToggleSplit = async (itemId: string, targetGuestId: string) => {
    setSavingSplit(true);

    try {
      const { data: ok, error } = await supabase.rpc("guest_toggle_split", {
        _token: guest.session_token,
        _table_id: tableId,
        _order_item_id: itemId,
        _guest_id: targetGuestId,
      });
      if (error || !ok) throw error ?? new Error("guest_toggle_split failed");
      await loadSplits();
    } catch {
      toast.error("Erro ao dividir item");
    } finally {
      setSavingSplit(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 pb-28 space-y-4">
      {/* My bill */}
      <div className="bg-primary/10 rounded-2xl p-4 space-y-3">
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">Minha conta ({guest.name})</span>
        </div>
        {myItemsWithCost.length > 0 ? (
          <>
            <div className="space-y-2">
              {myItemsWithCost.map((item) => (
                <div key={item.id} className="space-y-1">
                  <div className="flex justify-between items-start text-sm">
                    <div className="flex-1 min-w-0">
                      <span className="text-foreground">{item.quantity}x {item.menu_items.name}</span>
                      {item.splitCount > 0 && (
                        <Badge variant="secondary" className="ml-2 text-[10px]">
                          <Users className="h-2.5 w-2.5 mr-0.5" />
                          ÷{item.splitCount}
                        </Badge>
                      )}
                    </div>
                    <span className="text-foreground font-medium shrink-0">
                      R$ {item.myCost.toFixed(2)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            {myFee > 0 && (
              <div className="pt-2 border-t border-primary/20 space-y-1 text-sm text-muted-foreground">
                <div className="flex justify-between"><span>Consumo</span><span>R$ {myTotal.toFixed(2)}</span></div>
                <div className="flex justify-between"><span>Taxa de serviço ({serviceFeePercent}%)</span><span>R$ {myFee.toFixed(2)}</span></div>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-primary/20">
              <span className="font-bold text-foreground">Meu total</span>
              <span className="font-bold text-primary text-xl">R$ {(myTotal + myFee).toFixed(2)}</span>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Você ainda não tem itens na conta</p>
        )}
      </div>

      {/* Table total */}
      <div className="bg-card rounded-2xl border border-border p-4">
        {tableFee > 0 && (
          <div className="mb-2 space-y-1 text-sm text-muted-foreground">
            <div className="flex justify-between"><span>Consumo</span><span>R$ {tableTotal.toFixed(2)}</span></div>
            <div className="flex justify-between"><span>Taxa de serviço ({serviceFeePercent}%)</span><span>R$ {tableFee.toFixed(2)}</span></div>
          </div>
        )}
        <div className="flex justify-between items-center">
          <span className="text-sm font-semibold text-foreground">Total da Mesa</span>
          <span className="font-bold text-xl text-foreground">R$ {(tableTotal + tableFee).toFixed(2)}</span>
        </div>
      </div>

      {/* Bill actions */}
      <div className="bg-card rounded-2xl border border-border p-4 space-y-3">
        <h3 className="text-sm font-semibold text-foreground">Fechamento da conta</h3>
        <p className="text-xs text-muted-foreground">
          Solicite a conta e pague online quando quiser.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Button
            variant="outline"
            className="w-full gap-2"
            onClick={handleRequestBill}
            disabled={requestingBill || checkoutLoading || !hasItemsToCharge}
          >
            {requestingBill ? <Loader2 className="h-4 w-4 animate-spin" /> : <Receipt className="h-4 w-4" />}
            {requestingBill ? "Solicitando..." : "Pedir conta"}
          </Button>
          {cardEnabled && <Button
            className="w-full gap-2"
            onClick={handleStripeCheckout}
            disabled={checkoutLoading || requestingBill || !hasItemsToCharge}
          >
            {checkoutLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
            {checkoutLoading ? "Abrindo..." : "Pagar online (Stripe)"}
          </Button>}
          {pixEnabled && (
            <Button variant="outline" className="w-full gap-2 sm:col-span-2" onClick={handlePix} disabled={pixLoading || !hasItemsToCharge}>
              {pixLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
              {pixLoading ? "Abrindo Pix..." : "Pagar com Pix"}
            </Button>
          )}
          {mercadoPagoOnline && (
            <MercadoPagoOrderPay buildBody={mercadoPagoBody} disabled={!hasItemsToCharge} buttonClassName="w-full" onPaid={onRefresh} />
          )}
        </div>
        {!hasItemsToCharge && (
          <p className="text-xs text-muted-foreground">
            Ainda não existem itens para cobrar nesta mesa.
          </p>
        )}
      </div>

      {/* All table guests summary */}
      {tableGuests.length > 1 && (
        <div className="bg-card rounded-2xl border border-border p-4 space-y-2">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Users className="h-4 w-4 text-muted-foreground" />
            Consumo por pessoa
          </h3>
          <div className="space-y-1.5">
            {tableGuests.map((g) => {
              const gConsumed = allItems.reduce((sum, item) => sum + getItemCostForGuest(item, g.id), 0);
              const gTotal = gConsumed + serviceFee(gConsumed, serviceFeePercent);
              return (
                <div key={g.id} className="flex justify-between text-sm">
                  <span className={cn("text-foreground", g.id === guest.id && "font-bold")}>
                    {g.name} {g.id === guest.id && "(você)"}
                  </span>
                  <span className={cn("text-muted-foreground", g.id === guest.id && "font-bold text-primary")}>
                    R$ {gTotal.toFixed(2)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Orders list with split actions */}
      <h3 className="text-sm font-semibold text-muted-foreground">Pedidos da Mesa</h3>
      {tableOrders.length === 0 ? (
        <p className="text-center text-muted-foreground py-8">Nenhum pedido ainda</p>
      ) : (
        tableOrders
          .filter((o) => o.status !== "cancelado")
          .map((order) => (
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
                <div className="px-3 pb-3 space-y-2 border-t border-border pt-2">
                  {order.order_items.map((item) => {
                    const itemSplits = getSplitsForItem(item.id);
                    const isSplitting = splitItemId === item.id;

                    return (
                      <div key={item.id} className="space-y-1">
                        <div className="flex justify-between items-center text-sm">
                          <div className="flex items-center gap-1 flex-1 min-w-0">
                            <span className="text-foreground truncate">
                              {item.quantity}x {item.menu_items.name}
                            </span>
                            {itemSplits.length > 0 && (
                              <Badge variant="outline" className="text-[9px] shrink-0">
                                ÷{itemSplits.length}
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-muted-foreground text-xs">
                              R$ {(item.unit_price * item.quantity).toFixed(2)}
                            </span>
                            {tableGuests.length > 1 && (
                              <button
                                onClick={() => setSplitItemId(isSplitting ? null : item.id)}
                                className={cn(
                                  "p-1 rounded-md transition-colors",
                                  isSplitting
                                    ? "bg-primary text-primary-foreground"
                                    : "bg-secondary text-foreground hover:bg-muted"
                                )}
                                title="Dividir este item"
                              >
                                <Split className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Split guest selector */}
                        {isSplitting && (
                          <div className="ml-4 p-2 rounded-lg bg-muted/50 border border-border space-y-1.5">
                            <p className="text-xs font-medium text-muted-foreground">Dividir com:</p>
                            <div className="flex flex-wrap gap-1.5">
                              {tableGuests.map((g) => {
                                const isInSplit = itemSplits.some((s) => s.guest_id === g.id);
                                const isOwner = item.guest_id === g.id && itemSplits.length === 0;

                                return (
                                  <button
                                    key={g.id}
                                    onClick={() => handleToggleSplit(item.id, g.id)}
                                    disabled={savingSplit}
                                    className={cn(
                                      "flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium transition-all border",
                                      isInSplit || isOwner
                                        ? "bg-primary text-primary-foreground border-primary"
                                        : "bg-background text-foreground border-border hover:border-primary/50"
                                    )}
                                  >
                                    {(isInSplit || isOwner) && <Check className="h-3 w-3" />}
                                    {g.name}
                                    {g.id === guest.id && " (eu)"}
                                  </button>
                                );
                              })}
                            </div>
                            {itemSplits.length > 1 && (
                              <p className="text-xs text-primary font-medium">
                                R$ {(item.unit_price * item.quantity / itemSplits.length).toFixed(2)} por pessoa
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))
      )}

      <div className="sticky bottom-0 z-20 -mx-4 px-4 pb-4 pt-3 bg-gradient-to-t from-background via-background to-background/80">
        <div className="rounded-2xl border border-border bg-card p-2 shadow-lg">
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              className="h-12 gap-2"
              onClick={handleRequestBill}
              disabled={requestingBill || checkoutLoading || !hasItemsToCharge}
            >
              {requestingBill ? <Loader2 className="h-4 w-4 animate-spin" /> : <Receipt className="h-4 w-4" />}
              <span className="truncate">{requestingBill ? "Solicitando..." : "Pedir conta"}</span>
            </Button>
            {cardEnabled && <Button
              className="h-12 gap-2"
              onClick={handleStripeCheckout}
              disabled={checkoutLoading || requestingBill || !hasItemsToCharge}
            >
              {checkoutLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
              <span className="truncate">{checkoutLoading ? "Abrindo..." : "Pagar online"}</span>
            </Button>}
            {pixEnabled && (
              <Button variant="outline" className="h-12 gap-2 col-span-2" onClick={handlePix} disabled={pixLoading || !hasItemsToCharge}>
                {pixLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
                <span className="truncate">{pixLoading ? "Abrindo Pix..." : "Pagar com Pix"}</span>
              </Button>
            )}
            {mercadoPagoOnline && (
              <MercadoPagoOrderPay buildBody={mercadoPagoBody} disabled={!hasItemsToCharge} buttonClassName="h-12" onPaid={onRefresh} />
            )}
          </div>
          {!hasItemsToCharge && (
            <p className="px-2 pt-2 text-center text-xs text-muted-foreground">
              Nenhum item disponível para cobrança nesta mesa.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
