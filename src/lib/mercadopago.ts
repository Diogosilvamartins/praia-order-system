import { supabase } from "@/integrations/supabase/client";
import { functionErrorBody } from "@/lib/function-error";

/** Pix gerado pelo Mercado Pago para mostrar na tela. */
export type PixCharge = { id: string; amount_cents: number; qr_code: string; qr_code_base64?: string | null };

/** Chama uma função do Mercado Pago e devolve a resposta; em erro, lança a mensagem que o servidor mandou. */
export async function invokeMp<T = Record<string, unknown>>(fn: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    const details = await functionErrorBody(error);
    throw new Error(typeof details?.error === "string" ? details.error : "Não foi possível falar com o Mercado Pago");
  }
  return data as T;
}
