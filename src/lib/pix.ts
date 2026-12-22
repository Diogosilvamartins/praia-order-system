import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { openPayTab, goToPay, closePayTab } from "./pay-tab";

/** Abre a página de Pix do InfinitePay. Devolve true quando abriu. */
export async function startPix(
  fn: "infinitepay" | "subscription",
  body: Record<string, unknown>,
  alwaysNewTab = false,
  openedTab?: Window | null, // aba já aberta no clique, quando há outras etapas antes do Pix
) {
  const tab = openedTab === undefined ? openPayTab(alwaysNewTab) : openedTab;
  try {
    const { data, error } = await supabase.functions.invoke(fn, { body });
    if (error || !data?.url) {
      // Em erro, o motivo vem no corpo da resposta.
      const b = error ? await (error as { context?: Response }).context?.json?.().catch(() => null) : data;
      throw new Error(typeof b?.error === "string" ? b.error : "Não foi possível abrir o Pix");
    }
    goToPay(tab, data.url);
    return true;
  } catch (e) {
    closePayTab(tab);
    toast.error((e as Error).message, { duration: 15000 });
    return false;
  }
}

/** Dados que o InfinitePay devolve na volta do pagamento. */
export function pixReturnParams(params: URLSearchParams) {
  const order_nsu = params.get("order_nsu");
  if (!order_nsu) return null;
  return { order_nsu, transaction_nsu: params.get("transaction_nsu"), slug: params.get("slug") };
}
