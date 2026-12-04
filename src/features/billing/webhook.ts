import { createHmac, timingSafeEqual } from "node:crypto";

export type PaddleSubscriptionEvent = {
  eventId: string;
  eventType: string;
  occurredAt: Date;
  subscription: {
    id: string;
    customer_id: string;
    status: string;
    items: Array<{ price: { id: string; product_id?: string } }>;
    current_billing_period?: { starts_at?: string; ends_at?: string } | null;
    scheduled_change?: { action?: string; effective_at?: string | null } | null;
    custom_data?: { actor_id?: unknown } | null;
  };
};

export function verifyPaddleSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = 300,
): boolean {
  if (!signatureHeader || !secret) return false;
  const fields = signatureHeader.split(";").map((part) => part.trim());
  const timestamp = fields.find((part) => part.startsWith("ts="))?.slice(3);
  const signatures = fields.filter((part) => part.startsWith("h1=")).map((part) => part.slice(3));
  if (!timestamp || !/^\d+$/.test(timestamp) || signatures.length === 0) return false;
  const timestampSeconds = Number(timestamp);
  if (!Number.isSafeInteger(timestampSeconds) || Math.abs(nowSeconds - timestampSeconds) > toleranceSeconds) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}:${rawBody}`).digest();
  return signatures.some((signature) => {
    if (!/^[a-f\d]{64}$/i.test(signature)) return false;
    const candidate = Buffer.from(signature, "hex");
    return candidate.length === expected.length && timingSafeEqual(candidate, expected);
  });
}

export function parsePaddleSubscriptionEvent(rawBody: string): PaddleSubscriptionEvent | null {
  let value: unknown;
  try { value = JSON.parse(rawBody); } catch { return null; }
  if (!value || typeof value !== "object") return null;
  const envelope = value as Record<string, unknown>;
  if (typeof envelope.event_id !== "string" || typeof envelope.event_type !== "string" ||
      !envelope.event_type.startsWith("subscription.") || typeof envelope.occurred_at !== "string" ||
      !envelope.data || typeof envelope.data !== "object") return null;
  const data = envelope.data as Record<string, unknown>;
  if (typeof data.id !== "string" || typeof data.customer_id !== "string" || typeof data.status !== "string" ||
      !Array.isArray(data.items)) return null;
  const items = data.items.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const price = (item as Record<string, unknown>).price;
    if (!price || typeof price !== "object" || typeof (price as Record<string, unknown>).id !== "string") return [];
    const record = price as Record<string, unknown>;
    return [{ price: { id: record.id as string, ...(typeof record.product_id === "string" ? { product_id: record.product_id } : {}) } }];
  });
  const occurredAt = new Date(envelope.occurred_at);
  if (!Number.isFinite(occurredAt.getTime())) return null;
  const period = data.current_billing_period && typeof data.current_billing_period === "object"
    ? data.current_billing_period as Record<string, unknown> : null;
  const scheduled = data.scheduled_change && typeof data.scheduled_change === "object"
    ? data.scheduled_change as Record<string, unknown> : null;
  const custom = data.custom_data && typeof data.custom_data === "object"
    ? data.custom_data as Record<string, unknown> : null;
  return {
    eventId: envelope.event_id,
    eventType: envelope.event_type,
    occurredAt,
    subscription: {
      id: data.id,
      customer_id: data.customer_id,
      status: data.status,
      items,
      current_billing_period: period ? {
        ...(typeof period.starts_at === "string" ? { starts_at: period.starts_at } : {}),
        ...(typeof period.ends_at === "string" ? { ends_at: period.ends_at } : {}),
      } : null,
      scheduled_change: scheduled ? {
        ...(typeof scheduled.action === "string" ? { action: scheduled.action } : {}),
        ...(typeof scheduled.effective_at === "string" ? { effective_at: scheduled.effective_at } : {}),
      } : null,
      custom_data: custom && "actor_id" in custom ? { actor_id: custom.actor_id } : null,
    },
  };
}

export type EventOrderDecision = "duplicate" | "stale" | "apply";
export function decideWebhookEvent(
  seen: boolean,
  incomingOccurredAt: Date,
  lastOccurredAt: Date | null,
): EventOrderDecision {
  if (seen) return "duplicate";
  if (lastOccurredAt && incomingOccurredAt.getTime() <= lastOccurredAt.getTime()) return "stale";
  return "apply";
}
