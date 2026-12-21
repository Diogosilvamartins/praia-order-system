import { describe, it, expect } from "vitest";
import { countOverdue, deriveStatus, MONTHLY_PRICE_CENTS, shouldBlock } from "../../supabase/functions/subscription/rules";

const now = 1_800_000_000;
const day = 86400;

describe("mensalidade do sistema", () => {
  it("custa R$ 199,90", () => {
    expect(MONTHLY_PRICE_CENTS).toBe(19990);
  });

  it("não bloqueia com uma mensalidade atrasada", () => {
    expect(shouldBlock(1)).toBe(false);
    expect(deriveStatus(true, 1)).toBe("atrasada");
  });

  it("bloqueia na segunda mensalidade atrasada", () => {
    expect(shouldBlock(2)).toBe(true);
    expect(deriveStatus(true, 2)).toBe("bloqueada");
  });

  it("conta só cobranças vencidas e não pagas", () => {
    const invoices = [
      { status: "paid", due_date: now - 40 * day, created: now - 45 * day },
      { status: "open", due_date: now - 31 * day, created: now - 35 * day },
      { status: "open", due_date: now - 1 * day, created: now - 5 * day },
      { status: "open", due_date: now + 3 * day, created: now - 1 * day },
    ];
    expect(countOverdue(invoices, now)).toBe(2);
  });
});
