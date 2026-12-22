import { describe, expect, it } from "vitest";
import { buildPixPayload, normalizePixKey } from "@/lib/pix-qr";

describe("Pix do caixa", () => {
  it("monta o código com a chave, o valor da venda e o verificador", () => {
    const code = buildPixPayload({ key: "Loja@Email.com", amount: 3, name: "Barraca do Zé", city: "São Paulo" });
    expect(code).toBe(
      "00020126360014br.gov.bcb.pix0114loja@email.com52040000530398654043.005802BR5913BARRACA DO ZE6009SAO PAULO62070503***6304" + "623C",
    );
  });

  it("aceita CPF, CNPJ, celular com +55, e-mail e chave aleatória", () => {
    expect(normalizePixKey("123.456.789-09")).toBe("12345678909");
    expect(normalizePixKey("12.345.678/0001-95")).toBe("12345678000195");
    expect(normalizePixKey("+55 (11) 99988-7766")).toBe("+5511999887766");
    expect(normalizePixKey("123E4567-e89b-12d3-a456-426614174000")).toBe("123e4567-e89b-12d3-a456-426614174000");
  });

  it("recusa chave que não é Pix e valor zerado", () => {
    expect(normalizePixKey("abc")).toBe("");
    expect(() => buildPixPayload({ key: "abc", amount: 10 })).toThrow();
    expect(() => buildPixPayload({ key: "loja@email.com", amount: 0 })).toThrow();
  });
});
