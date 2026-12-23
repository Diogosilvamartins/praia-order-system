import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type GuestCancellation = {
  id: string;
  order_id: string;
  status: "pending" | "approved" | "rejected";
  reason: string;
};

export function useGuestOrderCancellations(tableId?: string, token?: string) {
  return useQuery({
    queryKey: ["guest-cancellations", tableId, token],
    enabled: !!tableId && !!token,
    refetchInterval: 10000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_guest_order_cancellations", { _table_id: tableId!, _token: token! });
      if (error) throw error;
      return data as unknown as GuestCancellation[];
    },
  });
}