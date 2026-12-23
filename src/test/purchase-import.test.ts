import { describe, expect, it } from "vitest";
import { convertPurchase, findIngredientMatch, normalizeUnit, parseNfeXml } from "@/lib/purchase-import";
import { certificateDaysLeft, certificateStatus } from "@/lib/certificate";
import { normalizeReceiptItems } from "../../supabase/functions/read-purchase-receipt/rules";

const NFE = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe>
  <det nItem="1"><prod><cProd>1</cProd><xProd>QUEIJO MUSSARELA FATIADO</xProd><uCom>KG</uCom><qCom>5.0000</qCom><vUnCom>32.9000000000</vUnCom></prod></det>
  <det nItem="2"><prod><cProd>2</cProd><xProd>REFRIGERANTE LATA 350ML</xProd><uCom>UN</uCom><qCom>24.0000</qCom><vUnCom>2.7500</vUnCom></prod></det>
</infNFe></NFe></nfeProc>`;

describe("XML da NF-e", () => {
  it("lê nome, unidade, quantidade e valor unitário de cada produto", () => {
    expect(parseNfeXml(NFE)).toEqual([
      { name: "QUEIJO MUSSARELA FATIADO", unit: "kg", quantity: 5, unitCost: 32.9 },
      { name: "REFRIGERANTE LATA 350ML", unit: "un", quantity: 24, unitCost: 2.75 },
    ]);
  });

  it("recusa arquivo que não é nota fiscal", () => {
    expect(() => parseNfeXml("<html><body>oi</body></html>")).toThrow("no_items");
    expect(() => parseNfeXml("isto não é xml <")).toThrow();
  });
});

describe("unidades da compra", () => {
  it("traduz as unidades da nota para as do estoque", () => {
    expect(normalizeUnit("KG")).toBe("kg");
    expect(normalizeUnit("LT")).toBe("L");
    expect(normalizeUnit("PCT")).toBe("pacote");
    expect(normalizeUnit("CX")).toBe("un");
  });

  it("converte kg para g mantendo o valor total da compra", () => {
    expect(convertPurchase(5, 30, "kg", "g")).toEqual({ quantity: 5000, unitCost: 0.03 });
    expect(convertPurchase(500, 0.01, "ml", "L")).toEqual({ quantity: 0.5, unitCost: 10 });
    expect(convertPurchase(2, 10, "kg", "un")).toBeNull();
  });
});

describe("conciliação com os insumos cadastrados", () => {
  const ingredients = [
    { id: "1", name: "Queijo mussarela", unit: "kg" },
    { id: "2", name: "Tomates", unit: "kg" },
    { id: "3", name: "Pão de hambúrguer", unit: "un" },
  ];

  it("vincula ao insumo de nome semelhante", () => {
    expect(findIngredientMatch("QUEIJO MUSSARELA FATIADO KG", ingredients)?.id).toBe("1");
    expect(findIngredientMatch("TOMATE", ingredients)?.id).toBe("2");
    expect(findIngredientMatch("PAO HAMBURGUER 50G", ingredients)?.id).toBe("3");
  });

  it("marca como novo quando não há insumo parecido", () => {
    expect(findIngredientMatch("DETERGENTE NEUTRO", ingredients)).toBeNull();
    expect(findIngredientMatch("QUEIJO PRATO", ingredients)).toBeNull();
  });
});

describe("itens lidos do cupom pela IA", () => {
  it("mantém só itens válidos, com unidade do estoque", () => {
    expect(normalizeReceiptItems({ items: [
      { name: " Tomate ", quantity: 1.235, unit: "KG", unit_price: 7.99 },
      { name: "", quantity: 1, unit: "un", unit_price: 2 },
      { name: "Sacola", quantity: 0, unit: "un", unit_price: 0.1 },
      { name: "Leite", quantity: 2, unit: "caixa", unit_price: 5.5 },
    ] })).toEqual([
      { name: "Tomate", quantity: 1.235, unit: "kg", unit_price: 7.99 },
      { name: "Leite", quantity: 2, unit: "un", unit_price: 5.5 },
    ]);
    expect(normalizeReceiptItems(null)).toEqual([]);
  });
});

describe("situação do certificado digital", () => {
  const now = new Date("2026-12-23T12:00:00Z");
  it("não configurado, ativo e vencido", () => {
    expect(certificateStatus(null, now)).toBe("none");
    expect(certificateStatus("2027-06-01T00:00:00Z", now)).toBe("active");
    expect(certificateStatus("2026-12-01T00:00:00Z", now)).toBe("expired");
  });
  it("conta os dias até vencer", () => {
    expect(certificateDaysLeft("2027-01-02T12:00:00Z", now)).toBe(10);
    expect(certificateDaysLeft("2026-12-01T00:00:00Z", now)).toBe(0);
  });
});
