export const MEAT_DONENESS = ["Mal passado", "Ao ponto para menos", "Ao ponto", "Ao ponto para mais", "Bem passado"] as const;
export type MeatDoneness = typeof MEAT_DONENESS[number];
export function meatDonenessNotes(value?: MeatDoneness): string | null {
  return value ? `Ponto da carne: ${value}` : null;
}
export function customerOrderItem(item: { id: string; quantity: number; doneness?: MeatDoneness }) {
  return { menu_item_id: item.id, quantity: item.quantity, notes: meatDonenessNotes(item.doneness) };
}
