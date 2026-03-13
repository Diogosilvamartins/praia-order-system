import { NavLink as RouterNavLink } from "react-router-dom";
import { cn } from "@/lib/utils";
import { LayoutDashboard, UtensilsCrossed, ClipboardList, Waves, Settings } from "lucide-react";

const links = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/cardapio", label: "Cardápio", icon: UtensilsCrossed },
  { to: "/pedidos", label: "Pedidos", icon: ClipboardList },
  { to: "/configuracoes", label: "Configurações", icon: Settings },
];

export function AppSidebar() {
  return (
    <aside className="fixed left-0 top-0 bottom-0 w-64 gradient-ocean flex flex-col z-50">
      <div className="p-6 flex items-center gap-3">
        <Waves className="h-8 w-8 text-seafoam animate-wave" />
        <div>
          <h1 className="text-lg font-display font-bold text-primary-foreground">BeachServe</h1>
          <p className="text-xs text-ocean-light">Gestão de Praia</p>
        </div>
      </div>

      <nav className="flex-1 px-3 space-y-1">
        {links.map((link) => (
          <RouterNavLink
            key={link.to}
            to={link.to}
            end={link.to === "/"}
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

      <div className="p-4 mx-3 mb-4 rounded-lg bg-sidebar-accent/30 text-center">
        <p className="text-xs text-sidebar-foreground/60">🌴 Bom trabalho hoje!</p>
      </div>
    </aside>
  );
}
