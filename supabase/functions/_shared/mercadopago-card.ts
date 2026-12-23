// Cartão dentro do sistema (Checkout Transparente): o navegador gera o token do cartão com a
// Public Key da conta e o servidor envia o pagamento ao Mercado Pago. O número do cartão nunca passa por aqui.
// deno-lint-ignore-file no-explicit-any
import { z } from "npm:zod@3.23.8";
import { mp } from "./mercadopago.ts";
import { cardStatusMessage } from "./mercadopago-rules.ts";

export const CardSchema = z.object({
  token: z.string().min(8).max(200),
  payment_method_id: z.string().min(2).max(40).regex(/^[a-z0-9_]+$/i),
  issuer_id: z.union([z.string().max(20), z.number()]).optional().nullable(),
  installments: z.number().int().min(1).max(24).catch(1),
  identification: z.object({ type: z.string().max(10), number: z.string().max(30) }).partial().optional().nullable(),
});
export type CardInput = z.infer<typeof CardSchema>;

type Options = { token?: string | null; description: string; notificationUrl: string; payerEmail: string; payerName?: string | null };

/**
 * Envia o pagamento com cartão de uma cobrança pendente. Cada tentativa usa uma chave própria;
 * um pagamento que ficou em análise trava novas tentativas para não cobrar duas vezes.
 */
export async function payCard(admin: any, row: any, card: CardInput, o: Options) {
  if (row.status !== "pending" || row.method !== "card") return { status: "invalid", paymentId: null, message: "Esta cobrança não está mais aberta." };
  if (row.payload?.card_in_process) return { status: "in_process", paymentId: null, message: cardStatusMessage("in_process", "") };
  const attempt = Number(row.payload?.card_attempts ?? 0) + 1;
  if (attempt > 8) return { status: "invalid", paymentId: null, message: "Muitas tentativas. Comece o pagamento de novo." };
  await admin.from("mercadopago_payments").update({ payload: { ...row.payload, card_attempts: attempt } }).eq("id", row.id);

  const id = card.identification;
  const issuer = card.issuer_id != null && /^\d+$/.test(String(card.issuer_id)) ? Number(card.issuer_id) : undefined;
  const payment = await mp("v1/payments", {
    method: "POST", token: o.token, idempotencyKey: `card-${row.id}-${attempt}`,
    body: {
      transaction_amount: row.amount_cents / 100,
      token: card.token,
      description: o.description,
      installments: card.installments,
      payment_method_id: card.payment_method_id,
      ...(issuer ? { issuer_id: issuer } : {}),
      external_reference: row.id,
      notification_url: o.notificationUrl,
      payer: {
        email: o.payerEmail,
        ...(o.payerName ? { first_name: o.payerName.slice(0, 80) } : {}),
        ...(id?.type && id?.number ? { identification: { type: id.type, number: id.number.replace(/\D/g, "") } } : {}),
      },
    },
  });
  const status = String(payment?.status ?? "");
  if (status === "in_process" || status === "pending") {
    await admin.from("mercadopago_payments").update({ payload: { ...row.payload, card_attempts: attempt, card_in_process: true } }).eq("id", row.id);
  }
  return {
    status, paymentId: /^\d+$/.test(String(payment?.id)) ? String(payment.id) : null,
    message: cardStatusMessage(status, String(payment?.status_detail ?? "")),
  };
}
