// Tempo do player de treinamento: cada cena dura 6 segundos, uma depois da outra.
export const SCENE_MS = 6000;

export const moduleDurationMs = (sceneCount: number) => sceneCount * SCENE_MS;

/** Cena que está na tela em um instante do módulo (a última continua na tela no fim). */
export function sceneAt(ms: number, sceneCount: number): number {
  if (sceneCount <= 0) return 0;
  return Math.min(sceneCount - 1, Math.max(0, Math.floor(ms / SCENE_MS)));
}

/** Avança o relógio sem passar do fim do módulo. */
export function advance(ms: number, deltaMs: number, sceneCount: number): number {
  return Math.min(moduleDurationMs(sceneCount), Math.max(0, ms + deltaMs));
}

/** Relógio no formato de player: 0:06, 1:12. */
export function formatClock(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
