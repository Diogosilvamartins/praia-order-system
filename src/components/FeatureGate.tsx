import { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Calculator, FileKey, Instagram, Sparkles, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppLayout } from "@/components/AppLayout";
import { usePlan } from "@/hooks/use-plan";
import { useUserRoles } from "@/hooks/useUserRoles";
import type { PlanFeature } from "../../supabase/functions/subscription/rules";

const info: Record<PlanFeature, { icon: LucideIcon; title: string; benefit: string; plan: string }> = {
  ai: {
    icon: Sparkles,
    title: "IA no Cardápio",
    benefit: "Crie descrições apetitosas para os seus produtos em segundos, só com o nome e a categoria.",
    plan: "Profissional",
  },
  instagram: {
    icon: Instagram,
    title: "Instagram e Divulgação",
    benefit: "Cadastre eventos e promoções no cardápio e divulgue os destaques no Instagram, com publicação direta ou automática todos os dias.",
    plan: "Profissional",
  },
  stock: {
    icon: Calculator,
    title: "Ficha Técnica, CMV e Estoque",
    benefit: "Saiba quanto custa cada produto, receba o preço sugerido, tenha baixa automática de estoque e veja o lucro real de cada venda.",
    plan: "Beach Club (Completo)",
  },
  fiscal: {
    icon: FileKey,
    title: "Certificado Digital A1",
    benefit: "Guarde com segurança o certificado digital do estabelecimento, pronto para a emissão de NF-e e NFC-e.",
    plan: "Profissional",
  },
};

interface Props {
  feature: PlanFeature;
  children: ReactNode;
  /** Mostra o aviso dentro do layout do painel (para páginas inteiras). */
  layout?: boolean;
}

/** Mostra o conteúdo só quando o plano do estabelecimento inclui o recurso; senão, o convite para upgrade. */
export function FeatureGate({ feature, children, layout }: Props) {
  const { has, isLoading } = usePlan();
  const { isAdmin } = useUserRoles();
  if (has(feature)) return <>{children}</>;
  if (isLoading) return layout ? <AppLayout><p className="text-muted-foreground">Carregando...</p></AppLayout> : null;

  const { icon: Icon, title, benefit, plan } = info[feature];
  const notice = (
    <div className="rounded-2xl border border-dashed border-primary/40 bg-primary/5 p-6 text-center space-y-3 max-w-xl mx-auto">
      <div className="mx-auto w-fit p-3 rounded-full bg-primary/10"><Icon className="h-6 w-6 text-primary" /></div>
      <h2 className="text-lg font-display font-bold text-foreground">{title}</h2>
      <p className="text-sm text-muted-foreground">{benefit}</p>
      <p className="text-sm text-foreground">Disponível a partir do plano <strong>{plan}</strong>.</p>
      {isAdmin ? (
        <Button asChild><Link to="/assinatura">Fazer Upgrade de Plano</Link></Button>
      ) : (
        <p className="text-xs text-muted-foreground">Fale com o responsável pelo estabelecimento para mudar de plano.</p>
      )}
    </div>
  );
  return layout ? <AppLayout>{notice}</AppLayout> : notice;
}
