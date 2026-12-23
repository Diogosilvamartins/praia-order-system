import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type GuestBill = { id: string; name: string; subtotal_cents: number; fee_cents: number; total_cents: number; paid_cents: number; pending: boolean };
export type TableBill = { table_id: string; total_cents: number; guests: GuestBill[] };
export function useTableBill(tableId: string | null, token?: string) {
  return useQuery({
    queryKey: ["table-bill", tableId, token ? "guest" : "staff"], enabled: !!tableId, refetchInterval: 10000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_table_bill", { _table_id: tableId!, _token: token ?? null });
      if (error) throw error;
      return data as unknown as TableBill;
    },
  });
}