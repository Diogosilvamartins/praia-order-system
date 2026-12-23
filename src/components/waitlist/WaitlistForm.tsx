import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { waitlistSchema } from "@/lib/waitlist";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export default function WaitlistForm({ slug, tenantId, onSuccess }: { slug?: string; tenantId?: string; onSuccess: (requestId: string) => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [people, setPeople] = useState("2");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const parsed = waitlistSchema.safeParse({ name, phone, party_size: people });
      if (!parsed.success) throw new Error(parsed.error.issues[0].message);
      const args = { _name: parsed.data.name, _phone: parsed.data.phone, _party_size: parsed.data.party_size, _request_id: requestId };
      const result = tenantId
        ? await supabase.rpc("staff_join_waitlist", { ...args, _tenant_id: tenantId })
        : await supabase.rpc("join_waitlist", { ...args, _slug: slug! });
      if (result.error) throw new Error("Não foi possível salvar. Confira os dados e tente novamente.");
    },
    onSuccess: () => { toast.success("Cadastro incluído na lista de espera!"); onSuccess(requestId); },
    onError: (e: Error) => setError(e.message),
  });
  const changed = () => { setError(""); setRequestId(crypto.randomUUID()); };
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); setError(""); save.mutate(); }}>
    <div className="space-y-2"><Label htmlFor="wait-name">Nome do cliente</Label><Input id="wait-name" autoComplete="name" value={name} maxLength={100} required disabled={save.isPending} onChange={e => { setName(e.target.value); changed(); }} /></div>
    <div className="space-y-2"><Label htmlFor="wait-phone">Telefone / WhatsApp</Label><Input id="wait-phone" type="tel" autoComplete="tel" placeholder="DDD + telefone" value={phone} maxLength={25} required disabled={save.isPending} onChange={e => { setPhone(e.target.value); changed(); }} /></div>
    <div className="space-y-2"><Label htmlFor="wait-people">Quantidade de pessoas</Label><Input id="wait-people" type="number" min={1} max={100} step={1} value={people} required disabled={save.isPending} onChange={e => { setPeople(e.target.value); changed(); }} /></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type="submit" className="w-full" disabled={save.isPending}>{save.isPending ? "Salvando..." : "Entrar na lista de espera"}</Button>
  </form>;
}
