// Pix "copia e cola" (BR Code estático) gerado a partir da chave Pix do restaurante.
// O cliente lê o QR Code no caixa e paga sem preencher nada; o caixa confere o recebimento.

const field = (id: string, value: string) => id + String(value.length).padStart(2, "0") + value;

const plain = (text: string, max: number) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ]/g, " ").replace(/\s+/g, " ").trim().toUpperCase().slice(0, max);

function crc16(text: string) {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Deixa a chave no formato que os bancos aceitam. Devolve "" quando não parece uma chave Pix. */
export function normalizePixKey(raw: string | null | undefined) {
  const key = (raw ?? "").trim();
  if (!key) return "";
  if (key.includes("@")) return /^\S+@\S+\.\S+$/.test(key) ? key.toLowerCase() : "";
  if (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) return key.toLowerCase();
  const digits = key.replace(/\D/g, "");
  if (key.startsWith("+")) return digits.length >= 12 && digits.length <= 13 ? "+" + digits : "";
  return digits.length === 11 || digits.length === 14 ? digits : ""; // CPF ou CNPJ
}

export function buildPixPayload(opts: { key: string; amount: number; name?: string | null; city?: string | null }) {
  const key = normalizePixKey(opts.key);
  if (!key) throw new Error("Chave Pix inválida");
  if (!(opts.amount > 0)) throw new Error("Valor inválido para o Pix");
  const body =
    field("00", "01") +
    field("26", field("00", "br.gov.bcb.pix") + field("01", key)) +
    field("52", "0000") +
    field("53", "986") +
    field("54", opts.amount.toFixed(2)) +
    field("58", "BR") +
    field("59", plain(opts.name || "", 25) || "RESTAURANTE") +
    field("60", plain(opts.city || "", 15) || "BRASIL") +
    field("62", field("05", "***")) +
    "6304";
  return body + crc16(body);
}
