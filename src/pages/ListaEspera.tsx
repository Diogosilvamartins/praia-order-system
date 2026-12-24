import { useEffect } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";
import { waitlistNotice, waitlistTrackingSchema } from "@/lib/waitlist";
import { Button } from "@/components/ui/button";
import { usePublicTenant } from "@/hooks/useTenant";
import WaitlistForm from "@/components/waitlist/WaitlistForm";
import { Users, CheckCircle2, BellRing } from "lucide-react";
import { useWaitlistAlert } from "@/hooks/use-waitlist-alert";
export default function ListaEspera() {
  const { slug } = useParams();
  const { publicTenant, isLoading } = usePublicTenant(slug);
  const [params, setParams] = useSearchParams();
  const token = params.get("acesso");
  const validToken = z.string().uuid().safeParse(token).success;
  const tracking = useQuery({ queryKey: ["my-waitlist", slug, token], enabled: !!slug && validToken,
    refetchInterval: 5000, refetchIntervalInBackground: true, refetchOnWindowFocus: "always", refetchOnReconnect: "always",
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_waitlist_entry", { _slug: slug!, _request_id: token! });
      if (error) throw error;
      return data ? waitlistTrackingSchema.parse(data) : null;
    },
  });
  const called = tracking.data?.status === "called";
  const alerts = useWaitlistAlert(called ? `${token}:${tracking.data.notified_at ?? tracking.data.updated_at}` : null, called || tracking.data?.status === "waiting");
  useEffect(() => {
    if (!called) return;
    const previous = document.title;
    document.title = "🔔 Sua mesa ficou disponível!";
    return () => { document.title = previous; };
  }, [called]);
  return <main data-testid="waitlist-page" data-called={called} className={`min-h-screen px-4 py-10 flex items-start justify-center transition-colors ${called ? "bg-success" : "bg-background"}`}>
    <section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 space-y-5 shadow-sm">
      {isLoading ? <p role="status">Carregando...</p> : !slug || !publicTenant ? <h1 className="text-xl font-bold">Estabelecimento não encontrado</h1> : <>
        <div className="flex items-center gap-3"><Users className="h-8 w-8 text-primary" /><div><p className="text-sm text-muted-foreground">{publicTenant.name}</p><h1 className="text-2xl font-display font-bold">Lista de espera</h1></div></div>
        {token ? <div className="space-y-4">
          {!validToken ? <p role="alert">Link de acompanhamento inválido.</p> : tracking.isLoading ? <p role="status">Consultando sua espera...</p> : tracking.isError && !tracking.data ? <div role="alert">Não foi possível atualizar seu chamado. <Button variant="link" onClick={() => tracking.refetch()}>Tentar novamente</Button></div> : !tracking.data ? <p role="alert">Cadastro não encontrado para este link.</p> : <>
            <div role={called ? "alert" : "status"} aria-live="polite" className={`rounded-xl border p-4 space-y-3 transition-colors ${called ? "border-success bg-success text-success-foreground" : "border-primary/30 bg-primary/5"}`}>
              {called ? <BellRing className={`h-10 w-10 ${alerts.ringing ? "motion-safe:animate-bounce" : ""}`} /> : <CheckCircle2 className="h-10 w-10 text-primary" />}
              <h2 className="text-xl font-bold">{tracking.data.status === "called" ? "Sua mesa ficou disponível!" : tracking.data.status === "waiting" ? "Você está na lista!" : tracking.data.status === "seated" ? "Atendimento confirmado" : "Espera cancelada"}</h2>
              <p className="font-semibold">{tracking.data.name} · {tracking.data.party_size} pessoa(s)</p>
              <p>{waitlistNotice(tracking.data)}</p>
              {alerts.ringing && <Button className="w-full bg-success-foreground text-success hover:bg-success-foreground/90" onClick={alerts.acknowledge}>Entendi, parar o aviso</Button>}
            </div>
            {tracking.isError && <p role="alert" className="text-sm">Sem conexão no momento. Tentando atualizar de novo...</p>}
            <Button className="w-full" variant="outline" onClick={alerts.enable}>{alerts.enabled ? "Testar som e vibração" : "Ativar som e vibração"}</Button>
            {alerts.error ? <p role="alert" className="text-sm">O telefone não liberou o som. Toque em ativar novamente; o aviso verde continua funcionando.</p> : alerts.enabled ? <p className="text-sm text-muted-foreground">Som ativado. Aumente o volume do telefone. {alerts.canVibrate ? "A vibração também está ligada." : "Este telefone não permite vibrar pela página; o som e a tela verde avisam você."}</p> : <p className="text-sm text-muted-foreground">Toque em qualquer lugar da tela para liberar o som do aviso.</p>}
            <Button variant="outline" className="w-full" disabled={tracking.isFetching} onClick={() => tracking.refetch()}>Atualizar meu chamado</Button>
            <p className="text-sm text-muted-foreground">Mantenha esta página aberta e na frente para receber o aviso; o som repete até você tocar em "Entendi". {alerts.awake ? "A tela ficará acesa enquanto você espera." : "Não deixe a tela do telefone apagar."} O chamado não reserva a mesa; confirme com a equipe.</p>
            <p className="text-xs text-muted-foreground">Guarde este endereço para voltar à sua espera. Ele é privado: não compartilhe com outras pessoas.</p>
          </>}
        </div> : <><p className="text-sm text-muted-foreground">Deixe seus dados para a equipe organizar o atendimento. Seus dados não aparecem para outros clientes.</p><WaitlistForm key={slug} slug={slug} onSuccess={requestId => setParams(prev => { prev.set("acesso", requestId); return prev; }, { replace: true })} /></>}
      </>}
    </section>
  </main>;
}
