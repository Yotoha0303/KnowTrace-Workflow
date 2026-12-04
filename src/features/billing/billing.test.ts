import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getBillingConfiguration } from "./config";
import { hasMonthlyEntitlement } from "./entitlements";
import { decideWebhookEvent, parsePaddleSubscriptionEvent, verifyPaddleSignature } from "./webhook";
import { isSameOriginRequest } from "./request-origin";

describe("billing configuration", () => {
  it("disables by default and safely disables incomplete settings", () => {
    expect(getBillingConfiguration({} as unknown as NodeJS.ProcessEnv)).toMatchObject({ enabled: false });
    expect(getBillingConfiguration({ BILLING_ENABLED: "true", PADDLE_ENVIRONMENT: "sandbox" } as unknown as NodeJS.ProcessEnv)).toMatchObject({ enabled: false, reason: expect.not.stringContaining("key") });
  });
});

describe("Paddle webhook signing", () => {
  const body = '{"event_id":"evt_1"}';
  const secret = "test-secret";
  const timestamp = 1_800_000_000;
  const signature = createHmac("sha256", secret).update(`${timestamp}:${body}`).digest("hex");
  it("accepts valid raw-body signature", () => expect(verifyPaddleSignature(body, `ts=${timestamp};h1=${signature}`, secret, timestamp)).toBe(true));
  it("rejects forged, malformed, and expired signatures", () => {
    expect(verifyPaddleSignature(body, `ts=${timestamp};h1=${"0".repeat(64)}`, secret, timestamp)).toBe(false);
    expect(verifyPaddleSignature(body, `ts=${timestamp - 301};h1=${signature}`, secret, timestamp)).toBe(false);
    expect(verifyPaddleSignature(body, "ts=abc;h1=bad", secret, timestamp)).toBe(false);
  });
});

describe("monthly subscription entitlement", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  const base = { status: "active", priceId: "pri_monthly", configuredMonthlyPriceId: "pri_monthly" };
  it.each(["trialing", "active", "past_due"])("grants %s", (status) => expect(hasMonthlyEntitlement({ ...base, status }, now)).toBe(true));
  it.each(["paused", "canceled"])("denies %s", (status) => expect(hasMonthlyEntitlement({ ...base, status }, now)).toBe(false));
  it("rejects non-configured prices and expires a scheduled cancellation", () => {
    expect(hasMonthlyEntitlement({ ...base, priceId: "pri_other" }, now)).toBe(false);
    expect(hasMonthlyEntitlement({ ...base, scheduledChange: { action: "cancel", effective_at: "2026-11-30T00:00:00Z" } }, now)).toBe(false);
    expect(hasMonthlyEntitlement({ ...base, scheduledChange: { action: "cancel", effective_at: "2026-12-02T00:00:00Z" } }, now)).toBe(true);
  });
});

describe("webhook event parsing and ordering", () => {
  it("parses subscription events without retaining unknown payload data", () => {
    const event = parsePaddleSubscriptionEvent(JSON.stringify({ event_id: "evt_1", event_type: "subscription.created", occurred_at: "2026-12-01T00:00:00Z", data: { id: "sub_1", customer_id: "ctm_1", status: "active", items: [{ price: { id: "pri_monthly", product_id: "pro_1" } }], raw_sensitive: "discard" } }));
    expect(event?.subscription.id).toBe("sub_1");
    expect(JSON.stringify(event)).not.toContain("raw_sensitive");
    expect(parsePaddleSubscriptionEvent("{}" )).toBeNull();
  });
  it("ignores duplicate and stale events but accepts newer events", () => {
    const last = new Date("2026-12-02T00:00:00Z");
    expect(decideWebhookEvent(true, new Date("2026-12-03T00:00:00Z"), last)).toBe("duplicate");
    expect(decideWebhookEvent(false, last, last)).toBe("stale");
    expect(decideWebhookEvent(false, new Date("2026-12-03T00:00:00Z"), last)).toBe("apply");
  });
});

describe("billing request origin", () => {
  it("accepts only same-origin browser actions", () => {
    expect(isSameOriginRequest(new Request("https://example.com/api/billing/checkout", { headers: { origin: "https://example.com" } }))).toBe(true);
    expect(isSameOriginRequest(new Request("https://example.com/api/billing/checkout", { headers: { origin: "https://evil.example" } }))).toBe(false);
    expect(isSameOriginRequest(new Request("https://example.com/api/billing/checkout"))).toBe(false);
  });
});
