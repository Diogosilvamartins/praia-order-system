// Contas da ficha técnica: custo, CMV, preço sugerido e lucro.

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Preço Sugerido = Custo Total / (CMV Desejado / 100). */
export function suggestedPrice(cost: number, targetCmvPercent: number): number | null {
  if (!(cost > 0) || !(targetCmvPercent > 0) || targetCmvPercent > 100) return null;
  return round2(cost / (targetCmvPercent / 100));
}

/** CMV Real (%) = (Custo Total / Preço de Venda) * 100. */
export const realCmvPercent = (cost: number, price: number): number | null => (price > 0 ? (cost / price) * 100 : null);

/** Lucro Bruto por unidade = Preço de Venda - Custo Total. */
export const grossProfit = (cost: number, price: number): number => round2(price - cost);

/** Margem de Lucro (%) = Lucro Bruto / Preço de Venda * 100. */
export const profitMarginPercent = (cost: number, price: number): number | null =>
  price > 0 ? ((price - cost) / price) * 100 : null;

export type PricingLevel = "good" | "warn" | "bad";

/** Verde: dentro da meta; amarelo: até 5 pontos acima; vermelho: acima disso ou sem lucro. */
export function cmvLevel(realCmv: number | null, targetCmvPercent: number): PricingLevel | null {
  if (realCmv == null) return null;
  if (realCmv >= 100) return "bad";
  if (realCmv <= targetCmvPercent) return "good";
  return realCmv <= targetCmvPercent + 5 ? "warn" : "bad";
}
