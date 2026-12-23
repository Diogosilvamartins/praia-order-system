import { useState, useMemo } from "react";
import { format, subDays, startOfDay, endOfDay, eachDayOfInterval, isWithinInterval, startOfWeek, startOfMonth } from "date-fns";
import { ptBR } from "date-fns/locale";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, CartesianGrid, Legend } from "recharts";
import { useOrders } from "@/hooks/use-orders";
import { useRecipeCosts } from "@/hooks/use-recipe-costs";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { CalendarIcon, TrendingUp, DollarSign, ShoppingBag, BarChart3, Wallet, TrendingDown } from "lucide-react";

type Period = "today" | "week" | "month" | "custom";

const COLORS = ["hsl(205,65%,36%)", "hsl(12,75%,58%)", "hsl(168,40%,60%)", "hsl(42,90%,60%)", "hsl(210,70%,22%)"];

const paymentLabels: Record<string, string> = {
  dinheiro: "Dinheiro",
  pix: "Pix",
  credito: "Crédito",
  debito: "Débito",
  online: "Online",
};

export function SalesReport() {
  const { orders } = useOrders();
  const { costByMenuItem } = useRecipeCosts();
  const [period, setPeriod] = useState<Period>("week");
  const [customFrom, setCustomFrom] = useState<Date | undefined>(subDays(new Date(), 7));
  const [customTo, setCustomTo] = useState<Date | undefined>(new Date());

  const dateRange = useMemo(() => {
    const now = new Date();
    switch (period) {
      case "today":
        return { from: startOfDay(now), to: endOfDay(now) };
      case "week":
        return { from: startOfWeek(now, { locale: ptBR }), to: endOfDay(now) };
      case "month":
        return { from: startOfMonth(now), to: endOfDay(now) };
      case "custom":
        return {
          from: customFrom ? startOfDay(customFrom) : subDays(now, 7),
          to: customTo ? endOfDay(customTo) : endOfDay(now),
        };
    }
  }, [period, customFrom, customTo]);

  const filteredOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== "cancelado" &&
          isWithinInterval(new Date(o.created_at), { start: dateRange.from, end: dateRange.to })
      ),
    [orders, dateRange]
  );

  // Calculate cost for an order
  const getOrderCost = (order: typeof orders[0]) => {
    return (order.order_items || []).reduce((sum, item) => {
      const unitCost = costByMenuItem[item.menu_item_id] || 0;
      return sum + unitCost * item.quantity;
    }, 0);
  };

  // Daily data with revenue, cost, profit
  const dailyData = useMemo(() => {
    const days = eachDayOfInterval({ start: dateRange.from, end: dateRange.to });
    return days.map((day) => {
      const dayOrders = filteredOrders.filter(
        (o) => format(new Date(o.created_at), "yyyy-MM-dd") === format(day, "yyyy-MM-dd")
      );
      const receita = dayOrders.reduce((sum, o) => sum + Number(o.total), 0);
      const custo = dayOrders.reduce((sum, o) => sum + getOrderCost(o), 0);
      return {
        date: format(day, "dd/MM", { locale: ptBR }),
        fullDate: format(day, "EEE, dd/MM", { locale: ptBR }),
        receita,
        custo,
        lucro: receita - custo,
        pedidos: dayOrders.length,
      };
    });
  }, [filteredOrders, dateRange, costByMenuItem]);

  // Payment method breakdown
  const paymentData = useMemo(() => {
    const methods: Record<string, number> = {};
    filteredOrders.forEach((o) => {
      const method = (o as any).payment_method || "dinheiro";
      methods[method] = (methods[method] || 0) + Number(o.total);
    });
    return Object.entries(methods).map(([name, value]) => ({
      name: paymentLabels[name] || name,
      value: Number(value.toFixed(2)),
    }));
  }, [filteredOrders]);

  // Category breakdown
  const categoryData = useMemo(() => {
    const cats: Record<string, { receita: number; custo: number }> = {};
    filteredOrders.forEach((o) => {
      o.order_items?.forEach((item) => {
        const cat = item.menu_items?.categories?.name || "Outros";
        if (!cats[cat]) cats[cat] = { receita: 0, custo: 0 };
        const itemReceita = Number(item.unit_price) * item.quantity;
        const itemCusto = (costByMenuItem[item.menu_item_id] || 0) * item.quantity;
        cats[cat].receita += itemReceita;
        cats[cat].custo += itemCusto;
      });
    });
    return Object.entries(cats)
      .map(([name, v]) => ({ name, receita: Number(v.receita.toFixed(2)), custo: Number(v.custo.toFixed(2)), lucro: Number((v.receita - v.custo).toFixed(2)) }))
      .sort((a, b) => b.receita - a.receita);
  }, [filteredOrders, costByMenuItem]);

  const totalRevenue = filteredOrders.reduce((sum, o) => sum + Number(o.total), 0);
  const totalCost = filteredOrders.reduce((sum, o) => sum + getOrderCost(o), 0);
  const totalProfit = totalRevenue - totalCost;
  const totalOrders = filteredOrders.length;
  const avgTicket = totalOrders > 0 ? totalRevenue / totalOrders : 0;
  const marginPct = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;

  return (
    <div className="space-y-5">
      {/* Period selector */}
      <div className="flex items-center gap-2 flex-wrap">
        <BarChart3 className="h-5 w-5 text-primary" />
        <h2 className="text-xl font-display font-semibold text-foreground mr-2">Relatório de Vendas</h2>
        {(["today", "week", "month", "custom"] as Period[]).map((p) => (
          <Button
            key={p}
            size="sm"
            variant={period === p ? "default" : "outline"}
            onClick={() => setPeriod(p)}
          >
            {{ today: "Hoje", week: "Semana", month: "Mês", custom: "Personalizado" }[p]}
          </Button>
        ))}
        {period === "custom" && (
          <div className="flex gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className={cn("gap-1", !customFrom && "text-muted-foreground")}>
                  <CalendarIcon className="h-3.5 w-3.5" />
                  {customFrom ? format(customFrom, "dd/MM/yyyy") : "De"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" selected={customFrom} onSelect={setCustomFrom} className="p-3 pointer-events-auto" locale={ptBR} />
              </PopoverContent>
            </Popover>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className={cn("gap-1", !customTo && "text-muted-foreground")}>
                  <CalendarIcon className="h-3.5 w-3.5" />
                  {customTo ? format(customTo, "dd/MM/yyyy") : "Até"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" selected={customTo} onSelect={setCustomTo} className="p-3 pointer-events-auto" locale={ptBR} />
              </PopoverContent>
            </Popover>
          </div>
        )}
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="glass rounded-xl p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
            <DollarSign className="h-4 w-4" /> Receita
          </div>
          <p className="text-xl font-bold text-foreground">R$ {totalRevenue.toFixed(2)}</p>
        </div>
        <div className="glass rounded-xl p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
            <TrendingDown className="h-4 w-4" /> Custo (CMV)
          </div>
          <p className="text-xl font-bold text-destructive">R$ {totalCost.toFixed(2)}</p>
        </div>
        <div className="glass rounded-xl p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
            <Wallet className="h-4 w-4" /> Lucro
          </div>
          <p className={cn("text-xl font-bold", totalProfit >= 0 ? "text-green-600" : "text-destructive")}>
            R$ {totalProfit.toFixed(2)}
          </p>
        </div>
        <div className="glass rounded-xl p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
            <TrendingUp className="h-4 w-4" /> Margem
          </div>
          <p className={cn("text-xl font-bold", marginPct >= 0 ? "text-green-600" : "text-destructive")}>
            {marginPct.toFixed(1)}%
          </p>
        </div>
        <div className="glass rounded-xl p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
            <ShoppingBag className="h-4 w-4" /> Pedidos
          </div>
          <p className="text-xl font-bold text-foreground">{totalOrders}</p>
        </div>
        <div className="glass rounded-xl p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
            <TrendingUp className="h-4 w-4" /> Ticket Médio
          </div>
          <p className="text-xl font-bold text-foreground">R$ {avgTicket.toFixed(2)}</p>
        </div>
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Revenue/Cost/Profit chart */}
        <div className="glass rounded-xl p-5">
          <h3 className="text-sm font-semibold text-foreground mb-4">Receita × Custo × Lucro por Dia</h3>
          {dailyData.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">Sem dados no período</p>
          ) : dailyData.length <= 7 ? (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(35,20%,88%)" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="hsl(210,10%,45%)" />
                <YAxis tick={{ fontSize: 11 }} stroke="hsl(210,10%,45%)" />
                <Tooltip
                  formatter={(v: number, name: string) => [`R$ ${v.toFixed(2)}`, name === "receita" ? "Receita" : name === "custo" ? "Custo" : "Lucro"]}
                  labelFormatter={(l, p) => p?.[0]?.payload?.fullDate || l}
                  contentStyle={{ borderRadius: 8, border: "1px solid hsl(35,20%,88%)" }}
                />
                <Legend formatter={(v) => v === "receita" ? "Receita" : v === "custo" ? "Custo" : "Lucro"} />
                <Bar dataKey="receita" fill="hsl(205,65%,36%)" radius={[6, 6, 0, 0]} />
                <Bar dataKey="custo" fill="hsl(12,75%,58%)" radius={[6, 6, 0, 0]} />
                <Bar dataKey="lucro" fill="hsl(168,40%,60%)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height={250}>
              <LineChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(35,20%,88%)" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="hsl(210,10%,45%)" />
                <YAxis tick={{ fontSize: 11 }} stroke="hsl(210,10%,45%)" />
                <Tooltip
                  formatter={(v: number, name: string) => [`R$ ${v.toFixed(2)}`, name === "receita" ? "Receita" : name === "custo" ? "Custo" : "Lucro"]}
                  labelFormatter={(l, p) => p?.[0]?.payload?.fullDate || l}
                  contentStyle={{ borderRadius: 8, border: "1px solid hsl(35,20%,88%)" }}
                />
                <Legend formatter={(v) => v === "receita" ? "Receita" : v === "custo" ? "Custo" : "Lucro"} />
                <Line type="monotone" dataKey="receita" stroke="hsl(205,65%,36%)" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="custo" stroke="hsl(12,75%,58%)" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="lucro" stroke="hsl(168,40%,60%)" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Payment method pie */}
        <div className="glass rounded-xl p-5">
          <h3 className="text-sm font-semibold text-foreground mb-4">Por Forma de Pagamento</h3>
          {paymentData.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">Sem dados no período</p>
          ) : (
            <div className="flex items-center gap-4">
              <ResponsiveContainer width="50%" height={200}>
                <PieChart>
                  <Pie data={paymentData} cx="50%" cy="50%" innerRadius={45} outerRadius={80} dataKey="value" paddingAngle={3}>
                    {paymentData.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => `R$ ${v.toFixed(2)}`} contentStyle={{ borderRadius: 8 }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-2">
                {paymentData.map((d, i) => (
                  <div key={d.name} className="flex items-center gap-2 text-sm">
                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                    <span className="text-muted-foreground">{d.name}</span>
                    <span className="font-medium text-foreground ml-auto">R$ {d.value.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Category breakdown with cost */}
      {categoryData.length > 0 && (
        <div className="glass rounded-xl p-5">
          <h3 className="text-sm font-semibold text-foreground mb-4">Receita × Custo por Categoria</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={categoryData} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(35,20%,88%)" />
              <XAxis type="number" tick={{ fontSize: 11 }} stroke="hsl(210,10%,45%)" />
              <YAxis dataKey="name" type="category" tick={{ fontSize: 11 }} stroke="hsl(210,10%,45%)" width={90} />
              <Tooltip formatter={(v: number, name: string) => [`R$ ${v.toFixed(2)}`, name === "receita" ? "Receita" : name === "custo" ? "Custo" : "Lucro"]} contentStyle={{ borderRadius: 8 }} />
              <Legend formatter={(v) => v === "receita" ? "Receita" : v === "custo" ? "Custo" : "Lucro"} />
              <Bar dataKey="receita" fill="hsl(205,65%,36%)" radius={[0, 6, 6, 0]} />
              <Bar dataKey="custo" fill="hsl(12,75%,58%)" radius={[0, 6, 6, 0]} />
              <Bar dataKey="lucro" fill="hsl(168,40%,60%)" radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
