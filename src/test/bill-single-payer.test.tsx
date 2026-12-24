import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import BillShares from "@/components/garcom/BillShares";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), locked: false }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("@/hooks/use-table-bill", () => ({ useTableBill: () => ({ data: {
  total_cents: 16720, locked: mocks.locked,
  guests: [{ id: "ana", name: "Ana", total_cents: 11000 }, { id: "bruno", name: "Bruno", total_cents: 5720 }],
  items: [{ id: "item", name: "Prato", quantity: 1, total_cents: 15200, shares: [{ guest_id: "ana", cents: 15200 }] }],
} }) }));
// Keep the test focused on the selected payer and submission, not Radix pointer handling in jsdom.
vi.mock("@/components/ui/select", () => ({
  Select: ({ children, onValueChange }: any) => <div>{children}<button onClick={() => onValueChange("bruno")}>Escolher Bruno</button></div>,
  SelectTrigger: ({ children }: any) => <div>{children}</div>, SelectValue: () => null,
  SelectContent: ({ children }: any) => <div>{children}</div>, SelectItem: ({ children }: any) => <div>{children}</div>,
}));
function open() { render(<QueryClientProvider client={new QueryClient()}><BillShares tableId="mesa" /></QueryClientProvider>); }
describe("garçom atribui a conta inteira", () => {
  beforeEach(() => { mocks.locked = false; mocks.rpc.mockReset().mockResolvedValue({ error: null }); });
  it("exige escolher uma pessoa e envia uma única atribuição de toda a conta", async () => {
    open(); fireEvent.click(screen.getByRole("button", { name: "Uma pessoa paga tudo" }));
    expect(screen.getByText("Total da conta: R$ 167,20")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Atribuir conta inteira" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Escolher Bruno" }));
    fireEvent.click(screen.getByRole("button", { name: "Atribuir conta inteira" }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("staff_assign_entire_bill", { _table_id: "mesa", _guest_id: "bruno" }));
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
  it("não permite reatribuir depois de iniciar ou confirmar pagamento", () => {
    mocks.locked = true; open(); expect(screen.getByRole("button", { name: "Uma pessoa paga tudo" })).toBeDisabled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});