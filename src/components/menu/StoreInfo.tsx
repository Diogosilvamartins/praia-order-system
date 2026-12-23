import { CalendarDays, Clock, DoorClosed } from "lucide-react";
import { formatEventDate, type PublicEvent } from "@/hooks/use-events";

type StoreBannerProps = {
  name: string;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  description?: string | null;
  prepTimeMinutes?: number | null;
};

/** Identidade do estabelecimento no topo do cardápio do cliente. */
export function StoreBanner({ name, logoUrl, bannerUrl, description, prepTimeMinutes }: StoreBannerProps) {
  if (!logoUrl && !bannerUrl && !description && !prepTimeMinutes) return null;
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      {bannerUrl && <img src={bannerUrl} alt={`Banner de ${name}`} className="h-32 w-full object-cover sm:h-44" />}
      <div className="flex items-start gap-3 p-4">
        {logoUrl && (
          <img src={logoUrl} alt={`Logo de ${name}`} className={`h-14 w-14 shrink-0 rounded-xl border border-border object-cover bg-background ${bannerUrl ? "-mt-10 shadow-md" : ""}`} />
        )}
        <div className="min-w-0 space-y-1">
          <h2 className="font-display font-bold text-foreground text-lg leading-tight">{name}</h2>
          {description && <p className="text-sm text-muted-foreground whitespace-pre-line">{description}</p>}
          {!!prepTimeMinutes && (
            <p className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
              <Clock className="h-4 w-4 text-primary" /> Preparo em cerca de {prepTimeMinutes} min
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/** Aviso de estabelecimento fechado; os pedidos ficam bloqueados enquanto aparece. */
export function ClosedNotice() {
  return (
    <div role="alert" className="flex items-center gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-destructive">
      <DoorClosed className="h-6 w-6 shrink-0" />
      <div>
        <p className="font-bold">Estabelecimento Fechado</p>
        <p className="text-sm">Você pode ver o cardápio, mas não é possível enviar pedidos agora.</p>
      </div>
    </div>
  );
}

/** Eventos e promoções ativos, no topo do cardápio do cliente. */
export function EventsStrip({ events }: { events: PublicEvent[] }) {
  if (events.length === 0) return null;
  return (
    <section aria-label="Eventos e promoções" className="space-y-2">
      <h2 className="font-display font-bold text-foreground">Eventos e promoções</h2>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {events.map((event) => (
          <article key={event.id} className="w-64 shrink-0 overflow-hidden rounded-2xl border border-border bg-card">
            {event.image_url && <img src={event.image_url} alt="" className="h-28 w-full object-cover" />}
            <div className="space-y-1 p-3">
              <h3 className="font-semibold leading-tight text-foreground">{event.title}</h3>
              {event.event_date && (
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
                  <CalendarDays className="h-3.5 w-3.5" /> {formatEventDate(event.event_date)}
                </p>
              )}
              {event.description && <p className="text-sm text-muted-foreground whitespace-pre-line">{event.description}</p>}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
