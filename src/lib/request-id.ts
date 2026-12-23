/**
 * Identificador do envio de um pedido (proteção contra duplicidade em internet instável).
 * O mesmo pedido reenviado usa o mesmo identificador; um pedido diferente recebe outro.
 */
export function createRequestIdTracker(newId: () => string = () => crypto.randomUUID()) {
  let current: { signature: string; id: string } | null = null;
  return {
    get(signature: string): string {
      if (!current || current.signature !== signature) current = { signature, id: newId() };
      return current.id;
    },
    /** Depois que o pedido foi confirmado, o próximo envio é um pedido novo. */
    reset() {
      current = null;
    },
  };
}

export function orderSignature(
  target: string,
  items: { menu_item_id: string; quantity: number; notes?: string | null }[]
): string {
  const lines = items
    .map((i) => `${i.menu_item_id}:${i.quantity}:${i.notes ?? ""}`)
    .sort();
  return JSON.stringify([target, lines]);
}
