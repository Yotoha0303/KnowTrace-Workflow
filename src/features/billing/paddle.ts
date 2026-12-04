import "server-only";

import type { BillingConfig } from "./config";

async function paddleRequest<T>(config: BillingConfig, path: string, body: unknown): Promise<T> {
  const response = await fetch(`${config.apiBaseUrl}${path}`, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error("Paddle request failed");
  return response.json() as Promise<T>;
}

export async function createMonthlyCheckout(config: BillingConfig, actorId: string) {
  const result = await paddleRequest<{ data?: { checkout?: { url?: string } } }>(config, "/transactions", {
    items: [{ price_id: config.monthlyPriceId, quantity: 1 }],
    custom_data: { actor_id: actorId, plan: "monthly" },
  });
  const url = result.data?.checkout?.url;
  if (!url) throw new Error("Paddle checkout unavailable");
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error("Paddle checkout unavailable");
  return parsed.toString();
}

export async function createCustomerPortal(config: BillingConfig, customerId: string, subscriptionIds: string[]) {
  const result = await paddleRequest<{ data?: { urls?: { general?: { overview?: string } } } }>(
    config,
    `/customers/${encodeURIComponent(customerId)}/portal-sessions`,
    subscriptionIds.length ? { subscription_ids: subscriptionIds } : {},
  );
  const url = result.data?.urls?.general?.overview;
  if (!url) throw new Error("Paddle portal unavailable");
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error("Paddle portal unavailable");
  return parsed.toString();
}
