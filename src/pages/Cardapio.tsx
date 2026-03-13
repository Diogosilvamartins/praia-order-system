import { useState } from "react";
import { motion } from "framer-motion";
import { AppLayout } from "@/components/AppLayout";
import { useMenuItems } from "@/hooks/use-menu-items";
import { cn } from "@/lib/utils";
import { Search } from "lucide-react";

type CategoryFilter = "bebidas" | "drinks" | "petiscos" | "pratos" | "sobremesas" | "hamburgueres" | "pizzas" | "sorvetes" | "doces" | "bolos" | "todos";

const categories: { key: CategoryFilter; label: string; emoji: string }[] = [
  { key: "todos", label: "Todos", emoji: "🏖️" },
  { key: "bebidas", label: "Bebidas", emoji: "🥤" },
  { key: "bolos", label: "Bolos", emoji: "🎂" },
  { key: "doces", label: "Doces", emoji: "🍫" },
  { key: "drinks", label: "Drinks", emoji: "🍹" },
  { key: "hamburgueres", label: "Hambúrgueres", emoji: "🍔" },
  { key: "petiscos", label: "Petiscos", emoji: "🍤" },
  { key: "pizzas", label: "Pizzas", emoji: "🍕" },
  { key: "pratos", label: "Pratos", emoji: "🐟" },
  { key: "sobremesas", label: "Sobremesas", emoji: "🍨" },
  { key: "sorvetes", label: "Sorvetes", emoji: "🍦" },
];

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.05 } },
};

const item = {
  hidden: { opacity: 0, scale: 0.95 },
  show: { opacity: 1, scale: 1 },
};

export default function Cardapio() {
  const { menuItems, isLoading } = useMenuItems();
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>("todos");
  const [search, setSearch] = useState("");

  const filtered = menuItems.filter((mi) => {
    const matchCategory = activeCategory === "todos" || mi.category === activeCategory;
    const matchSearch = mi.name.toLowerCase().includes(search.toLowerCase());
    return matchCategory && matchSearch;
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-display font-bold text-foreground">Cardápio</h1>
          <p className="text-muted-foreground mt-1">Gerencie os itens do cardápio 🌴</p>
        </div>

        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Buscar item..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-card border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition"
          />
        </div>

        <div className="flex gap-2 flex-wrap">
          {categories.map((cat) => (
            <button
              key={cat.key}
              onClick={() => setActiveCategory(cat.key)}
              className={cn(
                "px-4 py-2 rounded-full text-sm font-medium transition-all duration-200",
                activeCategory === cat.key
                  ? "bg-primary text-primary-foreground shadow-md"
                  : "bg-card text-muted-foreground hover:bg-secondary border border-border"
              )}
            >
              {cat.emoji} {cat.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <p className="text-muted-foreground">Carregando cardápio...</p>
        ) : (
          <motion.div
            variants={container}
            initial="hidden"
            animate="show"
            key={activeCategory + search}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {filtered.map((menuItem) => (
              <motion.div
                key={menuItem.id}
                variants={item}
                className="glass rounded-xl p-5 hover:shadow-lg transition-all duration-200 group"
              >
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <h3 className="font-semibold text-foreground group-hover:text-primary transition-colors">
                      {menuItem.name}
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1">{menuItem.description}</p>
                  </div>
                  <span className="text-lg font-bold text-accent ml-3">
                    R$ {Number(menuItem.price).toFixed(2)}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className={cn(
                    "text-xs px-2 py-1 rounded-full",
                    menuItem.available ? "bg-seafoam/20 text-foreground" : "bg-destructive/10 text-destructive"
                  )}>
                    {menuItem.available ? "Disponível" : "Indisponível"}
                  </span>
                </div>
              </motion.div>
            ))}
          </motion.div>
        )}
      </div>
    </AppLayout>
  );
}
