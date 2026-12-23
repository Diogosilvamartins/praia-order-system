// Senha do certificado criptografada (AES-GCM) com a chave CERT_ENCRYPTION_KEY, que só o servidor conhece.

async function key(): Promise<CryptoKey> {
  const secret = Deno.env.get("CERT_ENCRYPTION_KEY");
  if (!secret) throw new Error("CERT_ENCRYPTION_KEY ausente");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

export async function encryptSecret(plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), new TextEncoder().encode(plain));
  return `v1:${toBase64(iv)}:${toBase64(new Uint8Array(data))}`;
}

/** Para as funções do servidor que forem assinar notas com o certificado. */
export async function decryptSecret(stored: string): Promise<string> {
  const [version, iv, data] = stored.split(":");
  if (version !== "v1" || !iv || !data) throw new Error("Formato de senha desconhecido");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(iv) }, await key(), fromBase64(data));
  return new TextDecoder().decode(plain);
}
