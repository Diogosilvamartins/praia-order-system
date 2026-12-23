// Importação de compras (XML de NF-e ou cupom fiscal) para o estoque.

export const STOCK_UNITS = ["un", "kg", "g", "L", "ml", "fatia", "folha", "pacote"] as const;

export interface PurchaseItem {
  name: string;
  quantity: number;
  unit: string;
  unitCost: number;
}

export interface IngredientRef {
  id: string;
  name: string;
  unit: string;
}

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

/** Unidade da nota ou do cupom (KG, LT, PCT, CX...) na unidade usada no estoque; o que não é reconhecido vira "un". */
export function normalizeUnit(raw: string | null | undefined): string {
  const u = (raw ?? "").trim().toLowerCase().replace(/[^a-z]/g, "");
  if (["kg", "kgs", "kilo", "kilos", "quilo", "quilos"].includes(u)) return "kg";
  if (["g", "gr", "grs", "grama", "gramas"].includes(u)) return "g";
  if (["l", "lt", "lts", "litro", "litros"].includes(u)) return "L";
  if (["ml", "mls"].includes(u)) return "ml";
  if (["pct", "pac", "pacote", "pacotes"].includes(u)) return "pacote";
  return "un";
}

const SCALE: Record<string, { base: string; factor: number }> = {
  kg: { base: "g", factor: 1000 },
  g: { base: "g", factor: 1 },
  L: { base: "ml", factor: 1000 },
  ml: { base: "ml", factor: 1 },
};

/** Converte quantidade e custo unitário entre kg/g ou L/ml. Devolve null quando as unidades não se convertem. */
export function convertPurchase(quantity: number, unitCost: number, from: string, to: string): { quantity: number; unitCost: number } | null {
  if (from === to) return { quantity, unitCost };
  const a = SCALE[from];
  const b = SCALE[to];
  if (!a || !b || a.base !== b.base) return null;
  const k = a.factor / b.factor;
  return { quantity: round(quantity * k, 4), unitCost: round(unitCost / k, 6) };
}

const STOP_WORDS = new Set([
  "de", "da", "do", "das", "dos", "com", "sem", "em", "para", "tipo",
  "kg", "gr", "lt", "ml", "un", "und", "unid", "pct", "cx", "pc",
]);

function nameTokens(name: string): string[] {
  const words = name
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .split(/[^a-z]+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t))
    .map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t));
  return [...new Set(words)];
}

/** Semelhança entre dois nomes, de 0 a 1, pelas palavras em comum (sem acento, plural, números e unidades). */
export function nameSimilarity(a: string, b: string): number {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (!ta.length || !tb.length) return 0;
  const common = ta.filter((t) => tb.includes(t)).length;
  return (common / ta.length + common / tb.length) / 2;
}

/** Insumo já cadastrado com o nome mais parecido, ou null quando nenhum é parecido o bastante. */
export function findIngredientMatch<T extends IngredientRef>(name: string, ingredients: T[], threshold = 0.6): T | null {
  let best: T | null = null;
  let bestScore = 0;
  for (const ingredient of ingredients) {
    const score = nameSimilarity(name, ingredient.name);
    if (score > bestScore) {
      best = ingredient;
      bestScore = score;
    }
  }
  return bestScore >= threshold ? best : null;
}

/** Produtos de um XML de NF-e: nome (xProd), unidade (uCom), quantidade (qCom) e valor unitário (vUnCom). */
export function parseNfeXml(xml: string): PurchaseItem[] {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("invalid_xml");
  const text = (el: Element, tag: string) => el.getElementsByTagNameNS("*", tag)[0]?.textContent?.trim() ?? "";
  const items = Array.from(doc.getElementsByTagNameNS("*", "prod"))
    .map((prod) => ({
      name: text(prod, "xProd").slice(0, 120),
      unit: normalizeUnit(text(prod, "uCom")),
      quantity: round(Number(text(prod, "qCom")), 4),
      unitCost: round(Number(text(prod, "vUnCom")), 6),
    }))
    .filter((item) => item.name && item.quantity > 0 && item.unitCost >= 0);
  if (!items.length) throw new Error("no_items");
  return items;
}
