import { describe, expect, it } from "vitest";
import { canAccessRoute, getDefaultRoute } from "@/lib/access";

describe("acesso por perfil", () => {
  it("administrador abre qualquer tela", () => {
    for (const p of ["/", "/usuarios", "/configuracoes", "/pdv", "/garcom"]) expect(canAccessRoute(["admin"], p)).toBe(true);
  });
  it("dono do sistema abre qualquer tela", () => {
    for (const p of ["/", "/usuarios", "/configuracoes", "/assinatura"]) expect(canAccessRoute(["owner"], p)).toBe(true);
    expect(getDefaultRoute(["owner"])).toBe("/");
  });
  it("garçom abre só o módulo dele e os pedidos", () => {
    expect(canAccessRoute(["garcom"], "/garcom")).toBe(true);
    expect(canAccessRoute(["garcom"], "/pedidos")).toBe(true);
    for (const p of ["/", "/pdv", "/cardapio", "/usuarios", "/configuracoes", "/assinatura"]) expect(canAccessRoute(["garcom"], p)).toBe(false);
  });
  it("caixa abre só o PDV", () => {
    expect(canAccessRoute(["caixa"], "/pdv")).toBe(true);
    for (const p of ["/", "/garcom", "/pedidos", "/usuarios", "/configuracoes"]) expect(canAccessRoute(["caixa"], p)).toBe(false);
  });
  it("conta sem perfil não abre nenhuma tela", () => {
    for (const p of ["/", "/pdv", "/garcom", "/pedidos", "/usuarios"]) expect(canAccessRoute([], p)).toBe(false);
  });
  it("cada perfil cai na própria tela inicial", () => {
    expect(getDefaultRoute(["admin"])).toBe("/");
    expect(getDefaultRoute(["garcom"])).toBe("/garcom");
    expect(getDefaultRoute(["caixa"])).toBe("/pdv");
  });
});
