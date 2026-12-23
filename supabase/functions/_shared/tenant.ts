// Estabelecimentos (tenants): quem administra o quê e a configuração de cada um.
// deno-lint-ignore-file no-explicit-any

/** Estabelecimentos em que o usuário é dono ou gerente; isDev = desenvolvedor do sistema. */
export async function adminTenants(admin: any, userId: string): Promise<{ isDev: boolean; ids: string[] }> {
  const { data: dev } = await admin.from("user_roles").select("role").eq("user_id", userId).eq("role", "owner").maybeSingle();
  const { data } = await admin.from("tenant_members").select("tenant_id")
    .eq("user_id", userId).in("role", ["owner", "manager"]).order("created_at");
  return { isDev: !!dev, ids: (data ?? []).map((r: any) => r.tenant_id as string) };
}

/** Configuração de um estabelecimento; sem estabelecimento informado, vale a mais antiga (telas públicas ainda sem separação). */
export async function getSetting(admin: any, key: string, tenantId?: string | null): Promise<string | null> {
  let query = admin.from("app_settings").select("value").eq("key", key);
  if (tenantId) query = query.eq("tenant_id", tenantId);
  const { data } = await query.order("created_at", { ascending: true }).limit(1).maybeSingle();
  return data?.value ?? null;
}
