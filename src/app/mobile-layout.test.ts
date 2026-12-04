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

  it("lets the record detail grid and cards shrink to the viewport", () => {
    expect(css).toContain(".detail-grid { grid-template-columns: minmax(0, 1fr); }");
    expect(css).toContain(".detail-grid > * { min-width: 0; max-width: 100%; }");
    expect(css).toContain("overflow-x: clip");
  });
});
