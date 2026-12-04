import "server-only";

import { desc, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { billingCustomers, billingSubscriptions, billingWebhookEvents } from "@/server/db/schema";
import { hasMonthlyEntitlement } from "./entitlements";
import { decideWebhookEvent, type PaddleSubscriptionEvent } from "./webhook";

export async function getBillingSnapshot(actorId: string, monthlyPriceId?: string) {
  const [customer] = await db.select().from(billingCustomers).where(eq(billingCustomers.actorId, actorId)).limit(1);
  const subscriptions = await db.select().from(billingSubscriptions)
    .where(eq(billingSubscriptions.actorId, actorId)).orderBy(desc(billingSubscriptions.lastEventOccurredAt));
  const subscription = (monthlyPriceId
    ? subscriptions.find((row) => hasMonthlyEntitlement({
        status: row.status,
        priceId: row.paddlePriceId,
        configuredMonthlyPriceId: monthlyPriceId,
        currentPeriodEnd: row.currentPeriodEnd,
        scheduledChange: row.scheduledChange,
      }))
    : undefined) ?? subscriptions[0];
  return { customer, subscription, subscriptions };
}

export async function actorHasPaidEntitlement(actorId: string, monthlyPriceId: string, now = new Date()) {
  const { subscriptions } = await getBillingSnapshot(actorId, monthlyPriceId);
  return subscriptions.some((subscription) => hasMonthlyEntitlement({
    status: subscription.status,
    priceId: subscription.paddlePriceId,
    configuredMonthlyPriceId: monthlyPriceId,
    currentPeriodEnd: subscription.currentPeriodEnd,
    scheduledChange: subscription.scheduledChange,
  }, now));
}

export async function applySubscriptionEvent(event: PaddleSubscriptionEvent, configuredPriceId: string) {
  return db.transaction(async (tx) => {
    const [existingEvent] = await tx.select({ eventId: billingWebhookEvents.eventId }).from(billingWebhookEvents)
      .where(eq(billingWebhookEvents.eventId, event.eventId)).limit(1);
    if (existingEvent) return "duplicate" as const;

    const data = event.subscription;
    const [existingSubscription] = await tx.select().from(billingSubscriptions)
      .where(eq(billingSubscriptions.paddleSubscriptionId, data.id)).limit(1);
    const actorFromCustom = typeof data.custom_data?.actor_id === "string" && /^go-user:\d+$/.test(data.custom_data.actor_id)
      ? data.custom_data.actor_id : null;
    const [existingCustomer] = await tx.select().from(billingCustomers)
      .where(eq(billingCustomers.paddleCustomerId, data.customer_id)).limit(1);
    const actorId = existingSubscription?.actorId ?? existingCustomer?.actorId ?? actorFromCustom;
    const customerActorConflict = Boolean(
      existingCustomer && actorId && existingCustomer.actorId !== actorId,
    );
    const decision = decideWebhookEvent(false, event.occurredAt, existingSubscription?.lastEventOccurredAt ?? null);
    await tx.insert(billingWebhookEvents).values({ eventId: event.eventId, eventType: event.eventType, occurredAt: event.occurredAt, processedAt: new Date() });
    if (decision === "stale") return "stale" as const;
    if (!actorId || customerActorConflict) return "unmapped" as const;

    const matchingPrice = data.items.find((item) => item.price.id === configuredPriceId)?.price;
    const customerValues = { actorId, paddleCustomerId: data.customer_id, updatedAt: new Date() };
    await tx.insert(billingCustomers).values(customerValues).onConflictDoUpdate({
      target: billingCustomers.actorId,
      set: { paddleCustomerId: data.customer_id, updatedAt: new Date() },
    });
    const values = {
      actorId,
      paddleSubscriptionId: data.id,
      paddleCustomerId: data.customer_id,
      paddlePriceId: matchingPrice?.id ?? data.items[0]?.price.id ?? "unknown",
      paddleProductId: matchingPrice?.product_id ?? data.items[0]?.price.product_id ?? null,
      status: data.status,
      currentPeriodStart: data.current_billing_period?.starts_at ? new Date(data.current_billing_period.starts_at) : null,
      currentPeriodEnd: data.current_billing_period?.ends_at ? new Date(data.current_billing_period.ends_at) : null,
      scheduledChange: data.scheduled_change ?? null,
      lastEventOccurredAt: event.occurredAt,
      updatedAt: new Date(),
    };
    await tx.insert(billingSubscriptions).values(values).onConflictDoUpdate({
      target: billingSubscriptions.paddleSubscriptionId,
      set: values,
    });
    return matchingPrice ? "applied" as const : "price_mismatch" as const;
  });
}
