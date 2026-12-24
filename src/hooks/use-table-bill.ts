import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type GuestBill = { id: string; name: string; subtotal_cents: number; fee_cents: number; total_cents: number; paid_cents: number; pending: boolean };
export type BillItemShare = { guest_id: string; cents: number; fixed: boolean };
/** Para o cliente vêm só os próprios itens (my_cents); para a equipe, todos os itens com o rateio (shares). */
export type BillItem = { id: string; name: string; quantity: number; order_number: number; total_cents: number; my_cents?: number; shared?: boolean; shares?: BillItemShare[] };
export type TableBill = { table_id: string; total_cents: number; guests: GuestBill[]; items?: BillItem[]; locked?: boolean };
export function useTableBill(tableId: string | null, token?: string) {
  return useQuery({
    queryKey: ["table-bill", tableId, token ?? "staff"], enabled: !!tableId, refetchInterval: 10000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_table_bill", { _table_id: tableId!, _token: token ?? null });
      if (error) throw error;
      return data as unknown as TableBill;
    },
  });
}
