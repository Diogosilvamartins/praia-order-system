import { describe, expect, it } from "vitest";
import { moveInList } from "@/hooks/use-categories";

describe("ordem das categorias", () => {
  const list = ["Bebidas", "Petiscos e Entradas", "Pratos Principais"];

  it("sobe uma categoria trocando com a anterior", () => {
    expect(moveInList(list, "Pratos Principais", -1)).toEqual(["Bebidas", "Pratos Principais", "Petiscos e Entradas"]);
  });

  it("desce uma categoria trocando com a seguinte", () => {
    expect(moveInList(list, "Bebidas", 1)).toEqual(["Petiscos e Entradas", "Bebidas", "Pratos Principais"]);
  });

  it("não move a primeira para cima nem a última para baixo", () => {
    expect(moveInList(list, "Bebidas", -1)).toEqual(list);
    expect(moveInList(list, "Pratos Principais", 1)).toEqual(list);
  });
});
