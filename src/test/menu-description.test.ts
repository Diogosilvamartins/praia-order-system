import { describe, expect, it } from "vitest";
import { MAX_DESCRIPTION_LENGTH, normalizeDescription } from "../../supabase/functions/generate-menu-description/rules";

describe("normalizeDescription", () => {
  it("mantém a descrição gerada com no máximo 200 caracteres", () => {
    const raw = Array.from({ length: 40 }, () => "sabor fresco").join(" ");
    const result = normalizeDescription(raw);
    expect(result.length).toBeLessThanOrEqual(MAX_DESCRIPTION_LENGTH);
    expect(result.endsWith("fresco")).toBe(true);
  });

  it("não corta uma palavra no meio quando precisa encurtar", () => {
    const result = normalizeDescription(`${"a".repeat(190)} crocância refrescante`);
    expect(result).toBe("a".repeat(190));
  });

  it("remove quebras de linha e aspas externas sem mudar textos curtos", () => {
    expect(normalizeDescription("  “Camarão crocante,\ncom toque fresco.”  ")).toBe("Camarão crocante, com toque fresco.");
  });
});
