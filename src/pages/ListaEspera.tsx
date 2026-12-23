import { useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";
import { waitlistNotice, waitlistTrackingSchema } from "@/lib/waitlist";
import { Button } from "@/components/ui/button";
import { usePublicTenant } from "@/hooks/useTenant";
import WaitlistForm from "@/components/waitlist/WaitlistForm";
import { Users, CheckCircle2, BellRing } from "lucide-react";
export default function ListaEspera() {
  const { slug } = useParams();
  const { publicTenant, isLoading } = usePublicTenant(slug);
  const [params, setParams] = useSearchParams();
  const token = params.get("acesso");
  const validToken = z.string().uuid().safeParse(token).success;
  const tracking = useQuery({ queryKey: ["my-waitlist", slug, token], enabled: !!slug && validToken,
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_waitlist_entry", { _slug: slug!, _request_id: token! });
      if (error) throw error;
      return data ? waitlistTrackingSchema.parse(data) : null;
    },
  });
  return <main className="min-h-screen bg-background px-4 py-10 flex items-start justify-center">
    <section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 space-y-5 shadow-sm">
      {isLoading ? <p role="status">Carregando...</p> : !slug || !publicTenant ? <h1 className="text-xl font-bold">Estabelecimento não encontrado</h1> : <>
        <div className="flex items-center gap-3"><Users className="h-8 w-8 text-primary" /><div><p className="text-sm text-muted-foreground">{publicTenant.name}</p><h1 className="text-2xl font-display font-bold">Lista de espera</h1></div></div>
        {token ? <div className="space-y-4">
          {!validToken ? <p role="alert">Link de acompanhamento inválido.</p> : tracking.isLoading ? <p role="status">Consultando sua espera...</p> : tracking.isError ? <div role="alert">Não foi possível atualizar seu chamado. <Button variant="link" onClick={() => tracking.refetch()}>Tentar novamente</Button></div> : !tracking.data ? <p role="alert">Cadastro não encontrado para este link.</p> : <>
            <div role={tracking.data.status === "called" ? "alert" : "status"} aria-live="polite" className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
              {tracking.data.status === "called" ? <BellRing className="h-10 w-10 text-primary" /> : <CheckCircle2 className="h-10 w-10 text-primary" />}
              <h2 className="text-xl font-bold">{tracking.data.status === "called" ? "Sua mesa ficou disponível!" : tracking.data.status === "waiting" ? "Você está na lista!" : tracking.data.status === "seated" ? "Atendimento confirmado" : "Espera cancelada"}</h2>
              <p className="font-semibold">{tracking.data.name} · {tracking.data.party_size} pessoa(s)</p>
              <p>{waitlistNotice(tracking.data)}</p>
            </div>
            <Button variant="outline" className="w-full" disabled={tracking.isFetching} onClick={() => tracking.refetch()}>Atualizar meu chamado</Button>
            <p className="text-sm text-muted-foreground">Mantenha esta página aberta para receber o aviso. Ela atualiza automaticamente quando está visível. O chamado não reserva a mesa; confirme com a equipe.</p>
            <p className="text-xs text-muted-foreground">Guarde este endereço para voltar à sua espera. Ele é privado: não compartilhe com outras pessoas.</p>
          </>}
        </div> : <><p className="text-sm text-muted-foreground">Deixe seus dados para a equipe organizar o atendimento. Seus dados não aparecem para outros clientes.</p><WaitlistForm key={slug} slug={slug} onSuccess={requestId => setParams(prev => { prev.set("acesso", requestId); return prev; }, { replace: true })} /></>}
      </>}
    </section>
  </main>;
}
