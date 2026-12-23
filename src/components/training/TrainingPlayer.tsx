import { useEffect, useState } from "react";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SCENE_MS, advance, formatClock, moduleDurationMs, sceneAt } from "@/lib/training";
import type { TrainingModule } from "./modules";

const TICK_MS = 100;

/** Player leve de apresentação: cenas animadas com narração em texto, sem vídeo. */
export function TrainingPlayer({ module }: { module: TrainingModule }) {
  const count = module.scenes.length;
  const total = moduleDurationMs(count);
  const [ms, setMs] = useState(0);
  const [playing, setPlaying] = useState(true);

  const ended = ms >= total;
  useEffect(() => {
    if (!playing || ended) return;
    const id = window.setInterval(() => setMs((cur) => advance(cur, TICK_MS, count)), TICK_MS);
    return () => window.clearInterval(id);
  }, [playing, ended, count]);

  const index = sceneAt(ms, count);
  const scene = module.scenes[index];
  const goTo = (i: number) => setMs(Math.min(count - 1, Math.max(0, i)) * SCENE_MS);
  const restart = () => { setMs(0); setPlaying(true); };

  return (
    <div className="rounded-2xl border border-border bg-card overflow-hidden" data-testid="training-player">
      <div className="min-h-[17rem] flex items-center justify-center p-4 bg-gradient-to-br from-secondary/60 to-muted/40">
        {/* A chave refaz a animação a cada cena */}
        <div key={`${module.id}-${index}`} className="w-full flex justify-center">{scene.visual}</div>
      </div>

      <div className="p-4 space-y-3">
        <div aria-live="polite" className="min-h-[5.5rem]">
          <p className="text-xs font-medium text-primary">Cena {index + 1} de {count}</p>
          <h3 className="font-display font-bold text-foreground">{scene.title}</h3>
          <p className="text-sm text-muted-foreground">{scene.text}</p>
        </div>

        <div
          role="progressbar"
          aria-label="Progresso do módulo"
          aria-valuemin={0}
          aria-valuemax={Math.round(total / 1000)}
          aria-valuenow={Math.round(ms / 1000)}
          className="relative h-2 rounded-full bg-muted overflow-hidden cursor-pointer"
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setMs(advance(0, ((e.clientX - box.left) / box.width) * total, count));
          }}
        >
          <div className="h-full bg-primary transition-[width] duration-100 ease-linear" style={{ width: `${(ms / total) * 100}%` }} />
          {module.scenes.slice(1).map((_, i) => (
            <span key={i} className="absolute top-0 h-full w-0.5 bg-card" style={{ left: `${((i + 1) / count) * 100}%` }} />
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="icon" variant="outline" aria-label="Voltar" onClick={() => goTo(index - 1)} disabled={index === 0 && ms < 1000}>
            <SkipBack className="h-4 w-4" />
          </Button>
          <Button type="button" size="icon" aria-label={ended ? "Reproduzir de novo" : playing ? "Pausar" : "Reproduzir"} onClick={() => (ended ? restart() : setPlaying((p) => !p))}>
            {playing && !ended ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </Button>
          <Button type="button" size="icon" variant="outline" aria-label="Avançar" onClick={() => goTo(index + 1)} disabled={index === count - 1}>
            <SkipForward className="h-4 w-4" />
          </Button>
          <span className="text-xs tabular-nums text-muted-foreground" data-testid="training-clock">{formatClock(ms)} / {formatClock(total)}</span>
          <Button type="button" size="sm" variant="ghost" className="ml-auto gap-1.5" onClick={restart}>
            <RotateCcw className="h-4 w-4" /> Reiniciar
          </Button>
        </div>
      </div>
    </div>
  );
}
