import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useTenant } from "@/hooks/useTenant";
import { toast } from "sonner";

type CancellationAlert = {
  id: string; order_id: string; order_number: number; table_name: string;
  guest_name: string; reason: string; total: number; can_approve: boolean;
  items: { name: string; quantity: number }[];
};

export default function OrderCancellationAlerts() {
  const { tenantId } = useTenant();
  const queryClient = useQueryClient();
  const { data: requests = [], isError } = useQuery({
    queryKey: ["order-cancellations", tenantId], enabled: !!tenantId, refetchInterval: 10000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_order_cancellations", { _tenant_id: tenantId! });
      if (error) throw error;
      return data as unknown as CancellationAlert[];
    },
  });
  const mutation = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => {
      const { data, error } = await supabase.rpc("resolve_order_cancellation", { _request_id: id, _approve: approve });
      if (error) throw error;
      return data;
    },
    onSuccess: async (status) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["order-cancellations", tenantId] }),
        queryClient.invalidateQueries({ queryKey: ["orders", tenantId] }),
        queryClient.invalidateQueries({ queryKey: ["table-bill"] }),
        queryClient.invalidateQueries({ queryKey: ["ingredients", tenantId] }),
      ]);
      toast.success(status === "approved" ? "Cancelamento autorizado. Pedido retirado da conta." : "Cancelamento recusado. Pedido mantido na conta.");
    },
    onError: (error: Error) => { toast.error(error.message); queryClient.invalidateQueries({ queryKey: ["order-cancellations", tenantId] }); },
  });
  if (isError) return <p role="alert" className="text-sm text-destructive">Não foi possível conferir as solicitações de cancelamento. Tentaremos novamente.</p>;
  if (!requests.length) return null;
  return <section aria-label="Solicitações de cancelamento" className="space-y-2">
    <h2 className="font-semibold text-destructive">Cancelamentos solicitados ({requests.length})</h2>
    {requests.map((r) => <div key={r.id} className="bg-card border border-destructive/30 rounded-xl p-4 space-y-2">
      <p className="font-semibold">{r.table_name} · Pedido #{r.order_number}</p>
      <p className="text-sm">{r.guest_name} solicita cancelar: {r.reason}</p>
      <ul className="text-sm text-muted-foreground">{r.items.map((item, i) => <li key={i}>{item.quantity}x {item.name}</li>)}</ul>
      <p className="text-sm font-medium">Valor: {Number(r.total).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p>
      {!r.can_approve && <p className="text-xs text-destructive">Pedido entregue, pago, em pagamento ou de atendimento encerrado. Não pode ser autorizado.</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!r.can_approve || mutation.isPending} onClick={() => mutation.mutate({ id: r.id, approve: true })} aria-label={`Autorizar cancelamento do pedido ${r.order_number}`}>Autorizar cancelamento</Button>
        <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate({ id: r.id, approve: false })} aria-label={`Recusar cancelamento do pedido ${r.order_number}`}>Recusar</Button>
      </div>
    </div>)}
  </section>;
}