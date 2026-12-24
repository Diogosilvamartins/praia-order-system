import { NavLink as RouterNavLink, Link } from "react-router-dom";
import { useTenant } from "@/hooks/useTenant";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { LayoutDashboard, UtensilsCrossed, ClipboardList, Waves, Settings, Users, LogOut, Monitor, Armchair, GlassWater, ChefHat, Truck, Package, CreditCard, Store, GraduationCap } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useUserRoles, AppRole } from "@/hooks/useUserRoles";

type SidebarLink = {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: AppRole[]; // if undefined, admin only
};

const allLinks: SidebarLink[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, roles: ["admin"] },
  { to: "/pdv", label: "PDV", icon: Monitor, roles: ["admin", "caixa"] },
  { to: "/mesas", label: "Mesas", icon: Armchair, roles: ["admin"] },
  { to: "/cardapio", label: "Cardápio", icon: UtensilsCrossed, roles: ["admin"] },
  { to: "/estoque", label: "Estoque", icon: Package, roles: ["admin"] },
  { to: "/pedidos", label: "Pedidos", icon: ClipboardList, roles: ["admin", "garcom"] },
  { to: "/bar", label: "Bar", icon: GlassWater, roles: ["admin", "bar"] },
  { to: "/cozinha", label: "Cozinha", icon: ChefHat, roles: ["admin", "cozinha"] },
  { to: "/entregas", label: "Entregas", icon: Truck, roles: ["admin"] },
  { to: "/usuarios", label: "Usuários", icon: Users, roles: ["admin"] },
  { to: "/assinatura", label: "Assinatura", icon: CreditCard, roles: ["admin"] },
  { to: "/configuracoes", label: "Configurações", icon: Settings, roles: ["admin"] },
  { to: "/ajuda", label: "Ajuda e Treinamento", icon: GraduationCap, roles: ["admin"] },
];

interface AppSidebarProps {
  onNavigate?: () => void;
}

export function AppSidebar({ onNavigate }: AppSidebarProps) {
  const { signOut, user } = useAuth();
  const { roles, isAdmin, isOwner } = useUserRoles();
  const { tenants, activeTenant, tenantRole, setActiveTenant } = useTenant();

  const visibleLinks = allLinks.filter((link) => {
    if (isAdmin) return true;
    return link.roles?.some((r) => roles.includes(r));
  });

  return (
    <aside className="h-full gradient-ocean flex flex-col">
      <div className="p-6 flex items-center gap-3">
        <Waves className="h-8 w-8 text-seafoam animate-wave" />
        <div>
          <h1 className="text-lg font-display font-bold text-primary-foreground">BeachServe</h1>
          <p className="text-xs text-ocean-light truncate">{activeTenant?.name ?? "Gestão de Praia"}</p>
        </div>
      </div>

      {tenants.length > 1 && activeTenant && (
        <div className="px-3 mb-3">
          <Select value={activeTenant.id} onValueChange={setActiveTenant}>
            <SelectTrigger aria-label="Estabelecimento" className="bg-sidebar-accent/40 border-sidebar-border text-sidebar-foreground">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {tenants.map((t) => (
                <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
        {visibleLinks.map((link) => (
          <RouterNavLink
            key={link.to}
            to={link.to}
            end={link.to === "/"}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-all duration-200",
                isActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50"
              )
            }
          >
            <link.icon className="h-5 w-5" />
            {link.label}
          </RouterNavLink>
        ))}
      </nav>

      <div className="px-3 mb-2">
        {(isOwner || tenantRole === "owner") && (
          <Link
            to="/onboarding?novo=1"
            onClick={onNavigate}
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50 transition-all duration-200 w-full"
          >
            <Store className="h-5 w-5" />
            Novo estabelecimento
          </Link>
        )}
        <button
          onClick={() => { signOut(); onNavigate?.(); }}
          className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50 transition-all duration-200 w-full"
        >
          <LogOut className="h-5 w-5" />
          Sair
        </button>
      </div>

      <div className="p-4 mx-3 mb-4 rounded-lg bg-sidebar-accent/30 text-center">
        <p className="text-xs text-sidebar-foreground/60 truncate">
          {user?.email || "🌴 Bom trabalho hoje!"}
        </p>
      </div>
    </aside>
  );
}
