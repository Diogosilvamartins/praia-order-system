import { describe, expect, it } from "vitest";
import { SCENE_MS, advance, formatClock, moduleDurationMs, sceneAt } from "@/lib/training";
import { TRAINING_MODULES } from "@/components/training/modules";

describe("player de treinamento", () => {
  it("cada cena dura 6 segundos", () => {
    expect(SCENE_MS).toBe(6000);
    expect(sceneAt(0, 5)).toBe(0);
    expect(sceneAt(5999, 5)).toBe(0);
    expect(sceneAt(6000, 5)).toBe(1);
    expect(sceneAt(29999, 5)).toBe(4);
  });

  it("para no fim do módulo, com a última cena na tela", () => {
    expect(advance(29950, 100, 5)).toBe(30000);
    expect(advance(30000, 100, 5)).toBe(30000);
    expect(sceneAt(30000, 5)).toBe(4);
  });

  it("mostra o tempo como um player de vídeo", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(12400)).toBe("0:12");
    expect(formatClock(72000)).toBe("1:12");
  });

  it("tem 4 módulos de 30 a 45 segundos", () => {
    expect(TRAINING_MODULES).toHaveLength(4);
    for (const m of TRAINING_MODULES) {
      const seconds = moduleDurationMs(m.scenes.length) / 1000;
      expect(seconds).toBeGreaterThanOrEqual(30);
      expect(seconds).toBeLessThanOrEqual(45);
    }
  });
});
