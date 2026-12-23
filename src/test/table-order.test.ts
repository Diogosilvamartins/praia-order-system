import { describe, expect, it } from "vitest";
import { sortTablesByName } from "@/lib/table-order";

describe("ordem das mesas", () => {
  it("ordena pelo número, com a mesa 99 por último", () => {
    const names = ["4", "5", "6", "7", "99 - Balcão", "Mesa 10", "Mesa 8", "Mesa 9"];
    const sorted = sortTablesByName(names.map((name) => ({ name }))).map((t) => t.name);
    expect(sorted).toEqual(["4", "5", "6", "7", "Mesa 8", "Mesa 9", "Mesa 10", "99 - Balcão"]);
  });

  it("deixa mesas sem número depois das numeradas", () => {
    const sorted = sortTablesByName([{ name: "Varanda" }, { name: "Mesa 2" }]).map((t) => t.name);
    expect(sorted).toEqual(["Mesa 2", "Varanda"]);
  });
});
