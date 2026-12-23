import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import MeatDonenessSelect from "@/components/menu/MeatDonenessSelect";
it("permite escolher o ponto somente no produto marcado pela equipe", () => {
  const { rerender } = render(<MeatDonenessSelect enabled={false} name="Bife" quantity={1} onChange={() => {}} />);
  expect(screen.queryByRole("combobox", { name: "Ponto da carne de Bife" })).not.toBeInTheDocument();
  rerender(<MeatDonenessSelect enabled name="Bife" quantity={1} onChange={() => {}} />);
  expect(screen.getByRole("combobox", { name: "Ponto da carne de Bife" })).toBeInTheDocument();
});