import { describe, expect, it } from "vitest";
import { escapeHtml } from "@/lib/html";

describe("escapeHtml", () => {
  it("turns markup in a product name into plain text", () => {
    expect(escapeHtml('<img src=x onerror="alert(1)">')).toBe("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(escapeHtml("</td><script>x</script>")).not.toContain("<");
  });
  it("keeps ordinary names readable", () => {
    expect(escapeHtml("Açaí 500ml & granola")).toBe("Açaí 500ml &amp; granola");
    expect(escapeHtml(null)).toBe("");
  });
});
