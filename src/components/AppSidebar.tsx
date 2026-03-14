import { NavLink as RouterNavLink } from "react-router-dom";
import { cn } from "@/lib/utils";
import { LayoutDashboard, UtensilsCrossed, ClipboardList, Waves, Settings, Users, LogOut, Monitor, Armchair, GlassWater, ChefHat, Truck, Package } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

const links = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/pdv", label: "PDV", icon: Monitor },
  { to: "/mesas", label: "Mesas", icon: Armchair },
  { to: "/cardapio", label: "Cardápio", icon: UtensilsCrossed },
  { to: "/estoque", label: "Estoque", icon: Package },
  { to: "/pedidos", label: "Pedidos", icon: ClipboardList },
  { to: "/balcao", label: "Balcão", icon: GlassWater },
  { to: "/cozinha", label: "Cozinha", icon: ChefHat },
  { to: "/entregas", label: "Entregas", icon: Truck },
  { to: "/usuarios", label: "Usuários", icon: Users },
  { to: "/configuracoes", label: "Configurações", icon: Settings },
];

interface AppSidebarProps {
  onNavigate?: () => void;
}

export function AppSidebar({ onNavigate }: AppSidebarProps) {
  const { signOut, user } = useAuth();

  return (
    <aside className="h-full gradient-ocean flex flex-col">
      <div className="p-6 flex items-center gap-3">
        <Waves className="h-8 w-8 text-seafoam animate-wave" />
        <div>
          <h1 className="text-lg font-display font-bold text-primary-foreground">BeachServe</h1>
          <p className="text-xs text-ocean-light">Gestão de Praia</p>
        </div>
      </div>

      <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
        {links.map((link) => (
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
