import { useState } from "react";
import { useParams } from "react-router-dom";
import { usePublicTenant } from "@/hooks/useTenant";
import WaitlistForm from "@/components/waitlist/WaitlistForm";
import { Users, CheckCircle2 } from "lucide-react";
export default function ListaEspera() {
  const { slug } = useParams();
  const { publicTenant, isLoading } = usePublicTenant(slug);
  const [done, setDone] = useState(false);
  return <main className="min-h-screen bg-background px-4 py-10 flex items-start justify-center">
    <section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 space-y-5 shadow-sm">
      {isLoading ? <p role="status">Carregando...</p> : !slug || !publicTenant ? <h1 className="text-xl font-bold">Estabelecimento não encontrado</h1> : <>
        <div className="flex items-center gap-3"><Users className="h-8 w-8 text-primary" /><div><p className="text-sm text-muted-foreground">{publicTenant.name}</p><h1 className="text-2xl font-display font-bold">Lista de espera</h1></div></div>
        {done ? <div role="status" className="space-y-3"><CheckCircle2 className="h-10 w-10 text-primary" /><h2 className="text-xl font-bold">Você está na lista!</h2><p className="text-muted-foreground">Seu nome, telefone e quantidade de pessoas foram enviados à equipe do estabelecimento.</p></div> : <><p className="text-sm text-muted-foreground">Deixe seus dados para a equipe organizar o atendimento. Seus dados não aparecem para outros clientes.</p><WaitlistForm key={slug} slug={slug} onSuccess={() => setDone(true)} /></>}
      </>}
    </section>
  </main>;
}
