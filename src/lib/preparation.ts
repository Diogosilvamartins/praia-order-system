import type { PreparationArea } from "@/hooks/use-categories";

/** Um item entra somente na fila do destino escolhido no cadastro do produto. */
export function isItemForPreparationArea(
  itemArea: string | null | undefined,
  destination: PreparationArea,
): boolean {
  return itemArea === destination;
}
