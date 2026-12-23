import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { formatClock, moduleDurationMs } from "@/lib/training";
import { useTrainingPref } from "@/hooks/use-training-pref";
import { TRAINING_MODULES } from "./modules";
import { TrainingPlayer } from "./TrainingPlayer";

/** Lista de módulos + player. `onNavigate` fecha o modal de boas-vindas ao sair para praticar. */
export function TrainingCenter({ onNavigate }: { onNavigate?: () => void }) {
  const [activeId, setActiveId] = useState(TRAINING_MODULES[0].id);
  const active = TRAINING_MODULES.find((m) => m.id === activeId) ?? TRAINING_MODULES[0];
  const { showOnStart, setShowOnStart, isLoading } = useTrainingPref();

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 content-start">
          {TRAINING_MODULES.map((m, i) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={m.id === active.id}
              onClick={() => setActiveId(m.id)}
              className={cn(
                "text-left rounded-xl border p-3 transition",
                m.id === active.id ? "border-primary bg-primary/5" : "border-border bg-card hover:border-primary/40",
              )}
            >
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <m.icon className="h-4 w-4 text-primary" /> Módulo {i + 1} · {formatClock(moduleDurationMs(m.scenes.length))}
              </span>
              <span className="mt-1 block text-sm font-semibold text-foreground">{m.title}</span>
              <span className="block text-xs text-muted-foreground">{m.summary}</span>
            </button>
          ))}
        </div>

        <div className="space-y-3 min-w-0">
          {/* A chave reinicia o player ao trocar de módulo */}
          <TrainingPlayer key={active.id} module={active} />
          <Button asChild variant="outline" className="gap-2">
            <Link to={active.to} onClick={onNavigate}>
              Ir para esta tela agora <span className="text-muted-foreground">({active.toLabel})</span> <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm text-muted-foreground w-fit cursor-pointer">
        <Checkbox checked={!showOnStart} disabled={isLoading} onCheckedChange={(v) => setShowOnStart(v !== true)} />
        Não mostrar automaticamente no início
      </label>
    </div>
  );
}
