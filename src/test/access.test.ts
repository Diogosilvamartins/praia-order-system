import { describe, expect, it } from "vitest";
import { canAccessRoute, getDefaultRoute, getEffectiveRoles } from "@/lib/access";
import { isValidSlug, slugify } from "@/lib/slug";

describe("acesso por perfil", () => {
  it("administrador abre qualquer tela", () => {
    for (const p of ["/", "/usuarios", "/configuracoes", "/pdv", "/garcom"]) expect(canAccessRoute(["admin"], p)).toBe(true);
  });
  it("desenvolvedor abre qualquer tela", () => {
    for (const p of ["/", "/usuarios", "/configuracoes", "/assinatura"]) expect(canAccessRoute(["owner"], p)).toBe(true);
    expect(getDefaultRoute(["owner"])).toBe("/");
  });
  it("garçom abre só o módulo dele e os pedidos", () => {
    expect(canAccessRoute(["garcom"], "/garcom")).toBe(true);
    expect(canAccessRoute(["garcom"], "/pedidos")).toBe(true);
    for (const p of ["/", "/pdv", "/cardapio", "/usuarios", "/configuracoes", "/assinatura"]) expect(canAccessRoute(["garcom"], p)).toBe(false);
  });
  it("cozinha e bar abrem somente a própria operação", () => {
    expect(canAccessRoute(["cozinha"], "/cozinha")).toBe(true);
    expect(canAccessRoute(["bar"], "/bar")).toBe(true);
    expect(canAccessRoute(["bar"], "/balcao")).toBe(true);
    for (const p of ["/", "/pdv", "/cardapio", "/pedidos", "/garcom", "/usuarios", "/configuracoes"]) {
      expect(canAccessRoute(["cozinha"], p)).toBe(false);
      expect(canAccessRoute(["bar"], p)).toBe(false);
    }
    expect(canAccessRoute(["cozinha"], "/bar")).toBe(false);
    expect(canAccessRoute(["bar"], "/cozinha")).toBe(false);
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
    expect(getDefaultRoute(["cozinha"])).toBe("/cozinha");
    expect(getDefaultRoute(["bar"])).toBe("/bar");
    expect(getDefaultRoute(["caixa"])).toBe("/pdv");
  });
});

describe("telas administrativas por estabelecimento", () => {
  it("só dono e gerente do estabelecimento mantêm o perfil de administrador", () => {
    expect(getEffectiveRoles(["admin"], "owner")).toEqual(["admin"]);
    expect(getEffectiveRoles(["admin"], "manager")).toEqual(["admin"]);
    for (const role of ["waiter", "kitchen", "bar", "cashier", null]) expect(getEffectiveRoles(["admin"], role)).toEqual([]);
  });
  it("garçom e caixa não abrem configurações, usuários nem assinatura", () => {
    for (const p of ["/configuracoes", "/usuarios", "/assinatura"]) {
      expect(canAccessRoute(getEffectiveRoles(["admin", "garcom"], "waiter"), p)).toBe(false);
      expect(canAccessRoute(getEffectiveRoles(["caixa"], "cashier"), p)).toBe(false);
    }
  });
  it("desenvolvedor mantém tudo em qualquer estabelecimento", () => {
    expect(getEffectiveRoles(["owner", "admin"], null)).toEqual(["owner", "admin"]);
  });
});

describe("endereço amigável do estabelecimento", () => {
  it("gera a partir do nome, sem acentos nem espaços", () => {
    expect(slugify("Barraca do Sol & Mar")).toBe("barraca-do-sol-mar");
    expect(slugify("  Açaí União  ")).toBe("acai-uniao");
  });
  it("aceita só letras minúsculas, números e hífens, de 3 a 40 caracteres", () => {
    expect(isValidSlug("monster-burger")).toBe(true);
    for (const s of ["ab", "Monster", "a--b", "-abc", "abc-", "com espaço", "a".repeat(41)]) expect(isValidSlug(s)).toBe(false);
  });
});
