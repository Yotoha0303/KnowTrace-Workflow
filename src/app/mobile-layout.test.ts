import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const layout = readFileSync(join(process.cwd(), "src/app/layout.tsx"), "utf8");
const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

describe("mobile layout contract", () => {
  it("uses device-width without disabling accessibility zoom", () => {
    expect(layout).toContain('width: "device-width"');
    expect(layout).toContain("initialScale: 1");
    expect(layout).not.toContain("maximumScale");
    expect(layout).not.toContain("userScalable");
  });

  it("keeps the mobile header and menu button fixed to the viewport", () => {
    expect(css).toContain("height: calc(66px + env(safe-area-inset-top));");
    expect(css).toContain(".main-content { padding-top: calc(66px + env(safe-area-inset-top)); }");
    expect(css).toContain("top: calc(11px + env(safe-area-inset-top));");
    expect(css).toContain("left: calc(14px + env(safe-area-inset-left));");
    expect(css).toContain("padding: calc(72px + env(safe-area-inset-top))");
    expect(css).toContain("overscroll-behavior: contain;");
    expect(css).toContain("html.mobile-nav-open, html.mobile-nav-open body { overflow: hidden;");
  });

  it("lets the record detail grid and cards shrink to the viewport", () => {
    expect(css).toContain(".detail-grid { grid-template-columns: minmax(0, 1fr); }");
    expect(css).toContain(".detail-grid > * { min-width: 0; max-width: 100%; }");
    expect(css).toContain("overflow-x: clip");
  });
});
