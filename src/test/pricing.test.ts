import { describe, expect, it } from "vitest";
import { cmvLevel, grossProfit, profitMarginPercent, realCmvPercent, suggestedPrice } from "@/lib/pricing";

describe("precificação da ficha técnica", () => {
  it("preço sugerido = custo / (CMV desejado / 100)", () => {
    expect(suggestedPrice(12, 30)).toBe(40);
    expect(suggestedPrice(7.35, 28)).toBe(26.25);
    expect(suggestedPrice(0, 30)).toBeNull();
    expect(suggestedPrice(12, 0)).toBeNull();
  });

  it("CMV real = (custo / preço) * 100", () => {
    expect(realCmvPercent(12, 40)).toBe(30);
    expect(realCmvPercent(12, 0)).toBeNull();
  });

  it("lucro bruto = preço - custo, e margem sobre o preço", () => {
    expect(grossProfit(12, 40)).toBe(28);
    expect(grossProfit(12, 10)).toBe(-2);
    expect(profitMarginPercent(12, 40)).toBe(70);
  });

  it("indicador: verde na meta, amarelo até 5 pontos acima, vermelho além", () => {
    expect(cmvLevel(30, 30)).toBe("good");
    expect(cmvLevel(34, 30)).toBe("warn");
    expect(cmvLevel(36, 30)).toBe("bad");
    expect(cmvLevel(120, 30)).toBe("bad");
    expect(cmvLevel(null, 30)).toBeNull();
  });
});
