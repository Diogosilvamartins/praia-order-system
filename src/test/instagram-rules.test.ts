import { describe, expect, it } from "vitest";
import { isAutoPostDue, MAX_CAPTION_LENGTH, normalizeCaption } from "../../supabase/functions/instagram-direct-post/rules";

describe("postagem automática diária", () => {
  // 21:30 UTC = 18:30 em Brasília
  const now = new Date("2026-12-23T21:30:00Z");

  it("publica a partir do horário escolhido", () => {
    expect(isAutoPostDue("18:00:00", null, now)).toBe(true);
    expect(isAutoPostDue("19:00:00", null, now)).toBe(false);
  });

  it("publica só uma vez por dia", () => {
    expect(isAutoPostDue("18:00:00", "2026-12-23", now)).toBe(false);
    expect(isAutoPostDue("18:00:00", "2026-12-22", now)).toBe(true);
  });

  it("usa o dia de Brasília, não o UTC", () => {
    // 01:00 UTC do dia 24 ainda é 22:00 do dia 23 em Brasília
    expect(isAutoPostDue("18:00:00", "2026-12-23", new Date("2026-12-24T01:00:00Z"))).toBe(false);
  });
});

describe("legenda", () => {
  it("respeita o limite do Instagram", () => {
    expect(normalizeCaption("a".repeat(3000)).length).toBe(MAX_CAPTION_LENGTH);
    expect(normalizeCaption('  "Sol, mar e petisco"  ')).toBe("Sol, mar e petisco");
  });
});
