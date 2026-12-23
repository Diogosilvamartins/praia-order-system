import { describe, expect, it } from "vitest";
import { waitlistSchema, waitlistNotice } from "@/lib/waitlist";
describe("cadastro na lista de espera", () => {
  it("exige nome do cliente", () => { expect(waitlistSchema.safeParse({ name: "", phone: "11999999999", party_size: 2 }).success).toBe(false); });
  it("exige telefone válido com DDD e remove formatação", () => {
    expect(waitlistSchema.safeParse({ name: "Diogo", phone: "999", party_size: 2 }).success).toBe(false);
    expect(waitlistSchema.parse({ name: "Diogo", phone: "(11) 99999-9999", party_size: 2 }).phone).toBe("11999999999");
  });
  it("exige quantidade positiva e inteira de pessoas", () => {
    for (const party_size of [0, -1, 1.5]) expect(waitlistSchema.safeParse({ name: "Diogo", phone: "11999999999", party_size }).success).toBe(false);
    expect(waitlistSchema.parse({ name: "Diogo", phone: "11999999999", party_size: "2" }).party_size).toBe(2);
  });
  it("avisa a mesa disponível e a quantidade do próprio grupo", () => {
    expect(waitlistNotice({ name: "Diogo", party_size: 4, status: "called", table_name: "8", updated_at: "2026-12-23" })).toBe("A mesa 8 ficou disponível para seu grupo de 4 pessoa(s). Procure a equipe para ocupar a mesa.");
  });
  it("não anuncia mesa disponível antes do chamado", () => {
    expect(waitlistNotice({ name: "Diogo", party_size: 4, status: "waiting", updated_at: "2026-12-23" })).toContain("Você está aguardando.");
  });
});
