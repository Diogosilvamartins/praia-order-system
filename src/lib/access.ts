// Which screens each staff profile may open. The customer has no login: they use the public table/menu screens.
export const roleRoutes: Record<string, string[]> = {
  owner: ["*"],
  admin: ["*"],
  caixa: ["/pdv"],
  garcom: ["/garcom", "/pedidos"],
  cozinha: ["/cozinha"],
  bar: ["/bar", "/balcao"],
};

/** Papéis do estabelecimento que abrem as telas administrativas. */
export const adminTenantRoles = ["owner", "manager"];

/**
 * Perfis que valem no estabelecimento em uso: o desenvolvedor mantém tudo;
 * o perfil de administrador só vale para quem é dono ou gerente daquele estabelecimento.
 */
export function getEffectiveRoles(appRoles: string[], tenantRole: string | null): string[] {
  if (appRoles.includes("owner")) return appRoles;
  return appRoles.filter((r) => r !== "admin" || (!!tenantRole && adminTenantRoles.includes(tenantRole)));
}

export function getDefaultRoute(roles: string[]): string {
  if (roles.includes("owner") || roles.includes("admin")) return "/";
  if (roles.includes("garcom")) return "/garcom";
  if (roles.includes("cozinha")) return "/cozinha";
  if (roles.includes("bar")) return "/bar";
  if (roles.includes("caixa")) return "/pdv";
  return "/";
}

export function canAccessRoute(roles: string[], path: string): boolean {
  for (const role of roles) {
    const allowed = roleRoutes[role] || [];
    if (allowed.includes("*")) return true;
    if (allowed.some((r) => path === r || path.startsWith(r + "/"))) return true;
  }
  return false;
}
