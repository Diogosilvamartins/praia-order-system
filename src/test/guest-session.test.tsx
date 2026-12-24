import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import MesaCliente from "@/pages/MesaCliente";

vi.mock("@/hooks/useTenant", () => ({ useTenant: () => ({ setPublicTenantId: () => {} }) }));
vi.mock("@/hooks/use-menu-items", () => ({ useMenuItems: () => ({ menuItems: [], categoryLabels: {} }) }));
vi.mock("@/hooks/use-order-cancellations", () => ({ useGuestOrderCancellations: () => ({ data: [] }) }));
vi.mock("@/components/mesa/ContaScreen", () => ({ default: () => null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(async (name: string) => ({ data:
  name === "get_table_public" ? { id: "mesa", qr_token: "qr", name: "Mesa 1", status: "free", open_now: true } :
  name === "guest_by_token" ? { id: "cliente", session_token: "acesso-teste", name: "Cliente teste", phone: "11999999999" } :
  name === "get_qr_orders" ? [] : null, error: null,
})) } }));

afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); });
it("não expulsa o cliente por tempo, mesmo se a mesa ainda estiver livre", async () => {
  vi.useFakeTimers();
  localStorage.setItem("beachserve_guest_token", "acesso-teste");
  render(<MemoryRouter initialEntries={["/mesa/qr"]}><Routes><Route path="/mesa/:tableId" element={<MesaCliente />} /></Routes></MemoryRouter>);
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(screen.getByText("Olá, Cliente teste 👋")).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(31 * 60 * 1000); });
  expect(localStorage.getItem("beachserve_guest_token")).toBe("acesso-teste");
  expect(screen.getByText("Olá, Cliente teste 👋")).toBeInTheDocument();
});