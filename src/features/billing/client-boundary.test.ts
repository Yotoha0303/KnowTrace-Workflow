import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

describe("billing server boundary", () => {
  it("keeps secrets server-only and accepts no client billing identifiers", async () => {
    const config = await readFile(resolve(process.cwd(), "src/features/billing/config.ts"), "utf8");
    const checkout = await readFile(resolve(process.cwd(), "src/app/api/billing/checkout/route.ts"), "utf8");
    const component = await readFile(resolve(process.cwd(), "src/components/billing-section.tsx"), "utf8");
    expect(config).toContain('import "server-only"');
    expect(checkout).not.toContain("request.json");
    expect(checkout).not.toMatch(/price_id\s*:\s*\w/);
    expect(component).not.toContain("PADDLE_API_KEY");
    expect(component).not.toContain("PADDLE_WEBHOOK_SECRET");
  });
});
