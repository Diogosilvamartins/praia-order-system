import { supabase } from "@/integrations/supabase/client";

/**
 * Grava a linha única de um estabelecimento em tabelas com colunas secretas.
 * Um upsert comum falha nelas: para atualizar, o banco precisaria ler a coluna
 * secreta, e o navegador não tem essa permissão. Por isso: cria a linha se
 * faltar e depois atualiza só os campos enviados.
 */
export async function saveTenantSecretRow(
  table: "tenant_payment_credentials" | "instagram_integrations",
  tenantId: string,
  values: Record<string, unknown>,
) {
  const created = await supabase.from(table).upsert({ tenant_id: tenantId } as never, { onConflict: "tenant_id", ignoreDuplicates: true });
  if (created.error) throw created.error;
  const updated = await supabase.from(table).update(values as never).eq("tenant_id", tenantId);
  if (updated.error) throw updated.error;
}
