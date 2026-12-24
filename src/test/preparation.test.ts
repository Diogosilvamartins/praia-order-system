import { describe, expect, it } from "vitest";
import { isItemForPreparationArea } from "@/lib/preparation";

describe("destino de preparo do produto", () => {
  it("retirada pelo garçom não entra na cozinha nem no bar", () => {
    expect(isItemForPreparationArea("garcom", "garcom")).toBe(true);
    expect(isItemForPreparationArea("garcom", "cozinha")).toBe(false);
    expect(isItemForPreparationArea("garcom", "bar")).toBe(false);
  });

  it("cozinha e bar recebem somente os próprios produtos", () => {
    expect(isItemForPreparationArea("cozinha", "cozinha")).toBe(true);
    expect(isItemForPreparationArea("cozinha", "bar")).toBe(false);
    expect(isItemForPreparationArea("bar", "bar")).toBe(true);
    expect(isItemForPreparationArea("bar", "cozinha")).toBe(false);
  });
});
