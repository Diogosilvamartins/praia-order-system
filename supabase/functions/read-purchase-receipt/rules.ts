// Regras da leitura de cupom fiscal (sem dependências, para poder ser testado).

export interface ReceiptItem {
  name: string;
  quantity: number;
  unit: string;
  unit_price: number;
}

const UNITS: Record<string, string> = { kg: "kg", g: "g", l: "L", ml: "ml", un: "un", pacote: "pacote" };
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

/** Itens devolvidos pela IA: só os válidos, com unidade do estoque e no máximo 200 linhas. */
export function normalizeReceiptItems(raw: unknown): ReceiptItem[] {
  const list = (raw as { items?: unknown } | null)?.items;
  if (!Array.isArray(list)) return [];
  const items: ReceiptItem[] = [];
  for (const entry of list) {
    const item = entry as Record<string, unknown> | null;
    const name = typeof item?.name === "string" ? item.name.trim().slice(0, 120) : "";
    const quantity = Number(item?.quantity);
    const price = Number(item?.unit_price);
    if (!name || !(quantity > 0) || quantity > 1_000_000 || !(price >= 0) || price > 1_000_000) continue;
    const unit = UNITS[String(item?.unit ?? "").trim().toLowerCase()] ?? "un";
    items.push({ name, quantity: round(quantity, 4), unit, unit_price: round(price, 6) });
    if (items.length === 200) break;
  }
  return items;
}

/** Só páginas de consulta de NFC-e das secretarias de fazenda (endereços https terminados em .gov.br). */
export function isSefazUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.toLowerCase().endsWith(".gov.br") && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Texto visível de uma página HTML, para a IA ler os itens. */
export function htmlToText(html: string, maxChars = 30000): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);
}
