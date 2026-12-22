// Which screens each staff profile may open. The customer has no login: they use the public table/menu screens.
export const roleRoutes: Record<string, string[]> = {
  owner: ["*"],
  admin: ["*"],
  caixa: ["/pdv"],
  garcom: ["/garcom", "/pedidos"],
};

export function getDefaultRoute(roles: string[]): string {
  if (roles.includes("owner") || roles.includes("admin")) return "/";
  if (roles.includes("garcom")) return "/garcom";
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
