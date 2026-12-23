import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cancellationStatusLabel } from "@/lib/order-cancellation";
import type { GuestCancellation } from "@/hooks/use-order-cancellations";
import { toast } from "sonner";

export default function GuestOrderCancellation({ tableId, token, orderId, orderNumber, request, onRefresh }: {
  tableId: string; token: string; orderId: string; orderNumber: number;
  request?: GuestCancellation; onRefresh: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("guest_request_order_cancellation", {
        _table_id: tableId, _token: token, _order_id: orderId, _reason: reason.trim(),
      });
      if (error) throw error;
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["guest-cancellations", tableId, token] });
      onRefresh(); setOpen(false);
      toast.success("Solicitação enviada ao garçom. Aguarde a autorização.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (request) return <p role="status" className="px-4 pb-3 text-sm text-muted-foreground">{cancellationStatusLabel[request.status]}</p>;
  return <div className="px-4 pb-4 space-y-2">
    {!open ? <Button variant="outline" size="sm" onClick={() => setOpen(true)} aria-label={`Solicitar cancelamento do pedido ${orderNumber}`}>Solicitar cancelamento</Button> : <>
      <p className="text-xs text-muted-foreground">O pedido permanece na conta até o garçom autorizar. Esta solicitação cancela o pedido inteiro.</p>
      <Input aria-label={`Motivo do cancelamento do pedido ${orderNumber}`} placeholder="Motivo do cancelamento" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="flex gap-2">
        <Button size="sm" disabled={!reason.trim() || mutation.isPending} onClick={() => mutation.mutate()}> {mutation.isPending ? "Enviando..." : "Enviar solicitação"}</Button>
        <Button size="sm" variant="ghost" disabled={mutation.isPending} onClick={() => setOpen(false)}>Voltar</Button>
      </div>
    </>}
  </div>;
}