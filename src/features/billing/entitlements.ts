export type SubscriptionEntitlementInput = {
  status: string;
  priceId: string;
  configuredMonthlyPriceId: string;
  currentPeriodEnd?: Date | string | null;
  scheduledChange?: { action?: string; effective_at?: string | null } | null;
};

export function hasMonthlyEntitlement(
  subscription: SubscriptionEntitlementInput | null,
  now = new Date(),
): boolean {
  if (!subscription || !subscription.configuredMonthlyPriceId ||
      subscription.priceId !== subscription.configuredMonthlyPriceId) return false;
  if (!["trialing", "active", "past_due"].includes(subscription.status)) return false;
  const change = subscription.scheduledChange;
  if (change?.action === "cancel" && change.effective_at) {
    const effectiveAt = Date.parse(change.effective_at);
    if (Number.isFinite(effectiveAt) && now.getTime() >= effectiveAt) return false;
  }
  return true;
}
