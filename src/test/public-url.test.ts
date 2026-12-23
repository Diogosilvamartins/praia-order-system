import { describe, expect, it } from "vitest";
import { PUBLISHED_ORIGIN, publicOrigin } from "@/lib/public-url";

const at = (origin: string) => ({ origin, hostname: new URL(origin).hostname });

describe("publicOrigin", () => {
  it("opens waiter access on the public site instead of the Lovable editor", () => {
    for (const origin of [
      "http://localhost:8080",
      "https://id-preview--9fe3823a-bfab-4de2-bc1d-777b4f33aee5.lovable.app",
      "https://id-preview-6--9fe3823a-bfab-4de2-bc1d-777b4f33aee5.lovable.app",
    ]) expect(`${publicOrigin(at(origin))}/garcom`).toBe("https://beachserve.lovable.app/garcom");
  });

  it("uses the published address when the screen runs in a preview", () => {
    for (const o of [
      "https://9fe3823a-bfab-4de2-bc1d-777b4f33aee5.lovableproject.com",
      "https://id-preview--9fe3823a-bfab-4de2-bc1d-777b4f33aee5.lovable.app",
      "https://preview--beachserve.lovable.app",
      "http://localhost:8080",
    ]) expect(publicOrigin(at(o))).toBe(PUBLISHED_ORIGIN);
  });

  it("keeps the published address and custom domains", () => {
    expect(publicOrigin(at("https://beachserve.lovable.app"))).toBe("https://beachserve.lovable.app");
    expect(publicOrigin(at("https://www.minhabarraca.com.br"))).toBe("https://www.minhabarraca.com.br");
  });
});
