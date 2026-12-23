import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { useEffect } from "react";
import { sortTablesByName } from "@/lib/table-order";

export type DbTable = {
  id: string;
  qr_token: string;
  name: string;
  capacity: number;
  status: string;
  current_order_id: string | null;
  assigned_waiter_id: string | null;
  position_x: number;
  position_y: number;
  created_at: string;
  updated_at: string;
};

export type TableInput = {
  name: string;
  capacity: number;
};

export function useTables() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();

  const { data: tables = [], isLoading } = useQuery({
    queryKey: ["tables", tenantId],
    queryFn: async () => {
      let query = supabase.from("tables").select("*");
      if (tenantId) query = query.eq("tenant_id", tenantId);
      const { data, error } = await query.order("name");
      if (error) throw error;
      return sortTablesByName(data as DbTable[]);
    },
  });

  // Realtime
  useEffect(() => {
    const channel = supabase
      .channel("tables-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "tables" }, () => {
        queryClient.invalidateQueries({ queryKey: ["tables"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [queryClient]);

  const createTable = useMutation({
    mutationFn: async (input: TableInput) => {
      const { error } = await supabase.from("tables").insert({
        name: input.name,
        capacity: input.capacity,
        ...(tenantId ? { tenant_id: tenantId } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tables"] }),
  });

  const updateTable = useMutation({
    mutationFn: async ({ id, ...input }: Partial<DbTable> & { id: string }) => {
      const { error } = await supabase.from("tables").update(input).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tables"] }),
  });

  const deleteTable = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("tables").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tables"] }),
  });

  return { tables, isLoading, createTable, updateTable, deleteTable };
}
