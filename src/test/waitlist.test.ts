import { describe, expect, it } from "vitest";
import { waitlistSchema } from "@/lib/waitlist";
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
});
