import { describe, expect, it } from "vitest";
import { createRequestIdTracker, orderSignature } from "@/lib/request-id";

const counter = () => {
  let n = 0;
  return () => `id-${++n}`;
};

describe("proteção contra pedido duplicado", () => {
  it("reenviar o mesmo pedido usa o mesmo identificador", () => {
    const tracker = createRequestIdTracker(counter());
    const sig = orderSignature("Mesa 1", [{ menu_item_id: "a", quantity: 2 }]);
    expect(tracker.get(sig)).toBe("id-1");
    expect(tracker.get(sig)).toBe("id-1");
  });
  it("a ordem dos itens não muda o pedido", () => {
    const a = orderSignature("Mesa 1", [{ menu_item_id: "a", quantity: 1 }, { menu_item_id: "b", quantity: 2 }]);
    const b = orderSignature("Mesa 1", [{ menu_item_id: "b", quantity: 2 }, { menu_item_id: "a", quantity: 1 }]);
    expect(a).toBe(b);
  });
  it("pedido alterado ou de outra mesa recebe identificador novo", () => {
    const tracker = createRequestIdTracker(counter());
    expect(tracker.get(orderSignature("Mesa 1", [{ menu_item_id: "a", quantity: 1 }]))).toBe("id-1");
    expect(tracker.get(orderSignature("Mesa 1", [{ menu_item_id: "a", quantity: 2 }]))).toBe("id-2");
    expect(tracker.get(orderSignature("Mesa 2", [{ menu_item_id: "a", quantity: 2 }]))).toBe("id-3");
  });
  it("depois de confirmado, o mesmo pedido de novo é um pedido novo", () => {
    const tracker = createRequestIdTracker(counter());
    const sig = orderSignature("Mesa 1", [{ menu_item_id: "a", quantity: 1 }]);
    expect(tracker.get(sig)).toBe("id-1");
    tracker.reset();
    expect(tracker.get(sig)).toBe("id-2");
  });
});
