import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Store } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { useUserRoles } from "@/hooks/useUserRoles";
import { getDefaultRoute } from "@/lib/access";
import { isValidSlug, slugify } from "@/lib/slug";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const errorMessages: Record<string, string> = {
  slug_taken: "Esse endereço já está em uso. Escolha outro.",
  invalid_slug: "O endereço deve ter de 3 a 40 caracteres: letras minúsculas, números e hífens.",
  invalid_name: "O nome deve ter de 2 a 80 caracteres.",
  invalid_fee: "A taxa de serviço deve ficar entre 0 e 100.",
  not_allowed: "Sua conta já pertence à equipe de um estabelecimento e não pode cadastrar outro.",
};

export default function Onboarding() {
  const { user, loading, signOut } = useAuth();
  const { tenants, tenantRole, isLoading: tenantLoading, refetch, setActiveTenant } = useTenant();
  const { roles, isOwner, isLoading: rolesLoading } = useUserRoles();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [fee, setFee] = useState("10");
  const [saving, setSaving] = useState(false);

  if (loading || tenantLoading || rolesLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;

  // Quem já tem estabelecimento só volta aqui para cadastrar outro, e só o dono pode.
  const addingAnother = params.get("novo") === "1" && (isOwner || tenantRole === "owner");
  if (tenants.length > 0 && !addingAnother && !saving) return <Navigate to={getDefaultRoute(roles)} replace />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const feeNumber = Number(fee.replace(",", "."));
    if (trimmedName.length < 2) return toast.error(errorMessages.invalid_name);
    if (!isValidSlug(slug)) return toast.error(errorMessages.invalid_slug);
    if (fee.trim() === "" || isNaN(feeNumber) || feeNumber < 0 || feeNumber > 100) return toast.error(errorMessages.invalid_fee);

    setSaving(true);
    try {
      const { data: tenantId, error } = await supabase.rpc("create_tenant_with_owner", {
        _name: trimmedName,
        _slug: slug,
        _service_fee_percent: feeNumber,
      });
      if (error) throw error;
      setActiveTenant(tenantId as string);
      await Promise.all([refetch(), queryClient.invalidateQueries({ queryKey: ["user-roles"] })]);
      toast.success("Estabelecimento cadastrado!");
      navigate("/", { replace: true });
    } catch (err: any) {
      const key = Object.keys(errorMessages).find((k) => String(err?.message ?? "").includes(k));
      toast.error(key ? errorMessages[key] : "Não foi possível cadastrar o estabelecimento");
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <form onSubmit={handleSubmit} className="w-full max-w-md glass rounded-2xl p-6 space-y-5">
        <div className="space-y-2 text-center">
          <Store className="h-10 w-10 text-primary mx-auto" />
          <h1 className="text-2xl font-display font-bold text-foreground">Cadastre seu estabelecimento</h1>
          <p className="text-sm text-muted-foreground">
            Informe os dados do seu bar, barraca ou restaurante para começar a usar o sistema.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tenant-name">Nome do estabelecimento</Label>
          <Input
            id="tenant-name"
            value={name}
            maxLength={80}
            placeholder="Ex.: Barraca do Sol"
            onChange={(e) => {
              setName(e.target.value);
              if (!slugEdited) setSlug(slugify(e.target.value));
            }}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tenant-slug">Endereço amigável</Label>
          <Input
            id="tenant-slug"
            value={slug}
            maxLength={40}
            placeholder="barraca-do-sol"
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
            }}
          />
          <p className="text-xs text-muted-foreground">Letras minúsculas, números e hífens. Não pode repetir o de outro estabelecimento.</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tenant-fee">Taxa de serviço padrão (%)</Label>
          <Input
            id="tenant-fee"
            inputMode="decimal"
            value={fee}
            onChange={(e) => setFee(e.target.value)}
          />
        </div>

        <Button type="submit" className="w-full" disabled={saving}>
          {saving ? "Cadastrando..." : "Cadastrar estabelecimento"}
        </Button>
        {tenants.length > 0 ? (
          <Button type="button" variant="ghost" className="w-full" onClick={() => navigate("/")}>Voltar</Button>
        ) : (
          <Button type="button" variant="ghost" className="w-full" onClick={() => signOut()}>Sair</Button>
        )}
      </form>
    </div>
  );
}
