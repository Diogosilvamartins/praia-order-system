import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";

export type CashSession = {
  id: string;
  opened_by: string;
  closed_by: string | null;
  opening_amount: number;
  closing_amount: number | null;
  expected_amount: number | null;
  status: "open" | "closed";
  opened_at: string;
  closed_at: string | null;
  notes: string | null;
};

export type CashMovement = {
  id: string;
  session_id: string;
  type: "sale" | "withdrawal" | "deposit";
  amount: number;
  payment_method: string;
  description: string | null;
  order_id: string | null;
  created_by: string;
  created_at: string;
};

export function useCashSession() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();

  const { data: activeSession, isLoading: sessionLoading } = useQuery({
    queryKey: ["cash-session-active", tenantId],
    enabled: !!user,
    queryFn: async () => {
      let query = supabase.from("cash_sessions").select("*").eq("status", "open");
      if (tenantId) query = query.eq("tenant_id", tenantId);
      const { data, error } = await query
        .order("opened_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as CashSession | null;
    },
  });

  const { data: movements = [] } = useQuery({
    queryKey: ["cash-movements", activeSession?.id],
    enabled: !!activeSession,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cash_movements")
        .select("*")
        .eq("session_id", activeSession!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as CashMovement[];
    },
  });

  const openSession = useMutation({
    mutationFn: async (openingAmount: number) => {
      const { error } = await supabase.from("cash_sessions").insert({
        opened_by: user!.id,
        opening_amount: openingAmount,
        status: "open",
        ...(tenantId ? { tenant_id: tenantId } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["cash-session-active"] }),
  });

  const closeSession = useMutation({
    mutationFn: async ({ closingAmount, notes }: { closingAmount: number; notes?: string }) => {
      if (!activeSession) throw new Error("Nenhum caixa aberto");
      const { error } = await supabase
        .from("cash_sessions")
        .update({
          closed_by: user!.id,
          closing_amount: closingAmount,
          expected_amount: expectedAmount,
          status: "closed",
          closed_at: new Date().toISOString(),
          notes,
        })
        .eq("id", activeSession.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cash-session-active"] });
      queryClient.invalidateQueries({ queryKey: ["cash-movements"] });
    },
  });

  const addMovement = useMutation({
    mutationFn: async (movement: {
      type: "sale" | "withdrawal" | "deposit";
      amount: number;
      payment_method: string;
      description?: string;
      order_id?: string;
    }) => {
      if (!activeSession) throw new Error("Nenhum caixa aberto");
      const { error } = await supabase.from("cash_movements").insert({
        session_id: activeSession.id,
        type: movement.type,
        amount: movement.amount,
        payment_method: movement.payment_method,
        description: movement.description || null,
        order_id: movement.order_id || null,
        created_by: user!.id,
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["cash-movements"] }),
  });

  // Calculate expected amount
  const salesTotal = movements
    .filter((m) => m.type === "sale" && m.payment_method === "dinheiro")
    .reduce((sum, m) => sum + Number(m.amount), 0);
  const depositsTotal = movements
    .filter((m) => m.type === "deposit")
    .reduce((sum, m) => sum + Number(m.amount), 0);
  const withdrawalsTotal = movements
    .filter((m) => m.type === "withdrawal")
    .reduce((sum, m) => sum + Number(m.amount), 0);
  const expectedAmount =
    Number(activeSession?.opening_amount || 0) + salesTotal + depositsTotal - withdrawalsTotal;

  const totalSales = movements
    .filter((m) => m.type === "sale")
    .reduce((sum, m) => sum + Number(m.amount), 0);

  const salesByMethod = movements
    .filter((m) => m.type === "sale")
    .reduce((acc, m) => {
      acc[m.payment_method] = (acc[m.payment_method] || 0) + Number(m.amount);
      return acc;
    }, {} as Record<string, number>);

  return {
    activeSession,
    sessionLoading,
    movements,
    openSession,
    closeSession,
    addMovement,
    expectedAmount,
    totalSales,
    salesByMethod,
  };
}
