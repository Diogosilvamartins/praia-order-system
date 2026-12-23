import { useParams } from "react-router-dom";
import { usePublicTenant } from "@/hooks/useTenant";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useMenuItems } from "@/hooks/use-menu-items";
import { useAppSettings } from "@/hooks/use-app-settings";
import { motion } from "framer-motion";
import { Waves, UtensilsCrossed, MapPin, Phone, Clock, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function LandingPage() {
  const { slug } = useParams<{ slug: string }>();
  const { publicTenant } = usePublicTenant(slug);
  const menuPath = slug ? `/menu/${slug}` : "/menu";
  const { menuItems, categoryLabels } = useMenuItems();
  const { getSetting } = useAppSettings();

  const storeName = getSetting("store_name") || publicTenant?.name || "BeachServe";
  const whatsapp = getSetting("whatsapp_number");

  const availableItems = useMemo(() => menuItems.filter((i) => i.available && i.category_active), [menuItems]);
  const categories = useMemo(() => [...new Set(availableItems.map((i) => i.category))].sort(), [availableItems]);
  const featuredItems = useMemo(() => availableItems.filter((i) => i.image).slice(0, 6), [availableItems]);

  return (
    <div className="min-h-screen bg-background">
      {/* Hero */}
      <div className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-primary via-primary to-ocean-dark" />
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-10 left-10 text-8xl">🌴</div>
          <div className="absolute top-20 right-20 text-6xl">🏖️</div>
          <div className="absolute bottom-10 left-1/3 text-7xl">🌊</div>
        </div>
        <div className="relative z-10 px-6 py-16 md:py-24 text-center max-w-3xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <Waves className="h-12 w-12 text-seafoam mx-auto mb-4" />
            <h1 className="text-4xl md:text-6xl font-display font-bold text-primary-foreground mb-4">
              {storeName}
            </h1>
            <p className="text-lg md:text-xl text-primary-foreground/80 mb-8">
              Sabor à beira-mar. Peça direto do celular! 🏖️
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Link to={menuPath}>
                <Button size="lg" className="text-lg px-8 h-14 gap-2 bg-coral text-white hover:bg-coral/90">
                  <UtensilsCrossed className="h-5 w-5" />
                  Ver Cardápio
                </Button>
              </Link>
              {whatsapp && (
                <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer">
                  <Button size="lg" variant="outline" className="text-lg px-8 h-14 gap-2 border-green-500 bg-green-500 text-white hover:bg-green-600">
                    <Phone className="h-5 w-5" />
                    WhatsApp
                  </Button>
                </a>
              )}
            </div>
          </motion.div>
        </div>
        {/* Wave divider */}
        <svg className="absolute bottom-0 left-0 right-0" viewBox="0 0 1440 60" fill="none">
          <path d="M0 60L48 55C96 50 192 40 288 35C384 30 480 30 576 33C672 36 768 42 864 44C960 46 1056 44 1152 40C1248 36 1344 30 1392 27L1440 24V60H0Z" fill="hsl(var(--background))" />
        </svg>
      </div>

      {/* Categories */}
      <div className="max-w-5xl mx-auto px-6 py-12">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
        >
          <h2 className="text-2xl md:text-3xl font-display font-bold text-foreground text-center mb-8">
            Nosso Cardápio
          </h2>
          <div className="flex flex-wrap justify-center gap-3 mb-10">
            {categories.map((cat) => (
              <Link
                key={cat}
                to={menuPath}
                className="px-4 py-2.5 rounded-full bg-card border border-border text-sm font-medium text-foreground hover:bg-primary hover:text-primary-foreground transition-all"
              >
                {categoryLabels[cat] || cat}
              </Link>
            ))}
          </div>
        </motion.div>

        {/* Featured items */}
        {featuredItems.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
          >
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {featuredItems.map((item) => (
                <div key={item.id} className="rounded-2xl overflow-hidden bg-card border border-border shadow-sm hover:shadow-md transition-shadow">
                  {item.image && (
                    <img src={item.image} alt={item.name} className="w-full h-36 object-cover" />
                  )}
                  <div className="p-3">
                    <p className="font-medium text-foreground text-sm line-clamp-1">{item.name}</p>
                    <p className="text-primary font-bold text-sm mt-1">R$ {Number(item.price).toFixed(2)}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="text-center mt-6">
              <Link to={menuPath}>
                <Button variant="outline" className="gap-2">
                  Ver cardápio completo <ChevronRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </motion.div>
        )}
      </div>

      {/* Info section */}
      <div className="bg-card border-t border-border">
        <div className="max-w-5xl mx-auto px-6 py-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-center">
            <div>
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-3">
                <MapPin className="h-6 w-6 text-primary" />
              </div>
              <h3 className="font-semibold text-foreground mb-1">Na Praia</h3>
              <p className="text-sm text-muted-foreground">Atendimento direto na areia com entrega na barraca</p>
            </div>
            <div>
              <div className="w-12 h-12 rounded-full bg-accent/10 flex items-center justify-center mx-auto mb-3">
                <UtensilsCrossed className="h-6 w-6 text-accent" />
              </div>
              <h3 className="font-semibold text-foreground mb-1">Cardápio Completo</h3>
              <p className="text-sm text-muted-foreground">Bebidas geladas, petiscos e pratos feitos na hora</p>
            </div>
            <div>
              <div className="w-12 h-12 rounded-full bg-seafoam/10 flex items-center justify-center mx-auto mb-3">
                <Clock className="h-6 w-6 text-seafoam" />
              </div>
              <h3 className="font-semibold text-foreground mb-1">Rápido e Prático</h3>
              <p className="text-sm text-muted-foreground">Peça pelo celular e receba na sua mesa</p>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="bg-primary text-primary-foreground py-8 px-6 text-center">
        <Waves className="h-6 w-6 mx-auto mb-2 text-seafoam" />
        <p className="font-display font-bold">{storeName}</p>
        <p className="text-sm text-primary-foreground/60 mt-1">Feito com ☀️ na praia</p>
      </footer>
    </div>
  );
}
