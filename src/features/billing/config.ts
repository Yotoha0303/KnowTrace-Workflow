import "server-only";

export type BillingConfig = {
  enabled: true;
  environment: "sandbox" | "production";
  apiKey: string;
  webhookSecret: string;
  monthlyPriceId: string;
  apiBaseUrl: string;
};

export type BillingConfiguration =
  | BillingConfig
  | { enabled: false; reason: string };

export function getBillingConfiguration(
  env: NodeJS.ProcessEnv = process.env,
): BillingConfiguration {
  if (env.BILLING_ENABLED !== "true") {
    return { enabled: false, reason: "订阅功能尚未启用。" };
  }
  const environment = env.PADDLE_ENVIRONMENT;
  if (environment !== "sandbox" && environment !== "production") {
    return { enabled: false, reason: "订阅配置不完整，暂不可用。" };
  }
  const apiKey = env.PADDLE_API_KEY?.trim();
  const webhookSecret = env.PADDLE_WEBHOOK_SECRET?.trim();
  const monthlyPriceId = env.PADDLE_MONTHLY_PRICE_ID?.trim();
  if (!apiKey || !webhookSecret || !monthlyPriceId || !/^pri_[A-Za-z0-9]+$/.test(monthlyPriceId)) {
    return { enabled: false, reason: "订阅配置不完整，暂不可用。" };
  }
  return {
    enabled: true,
    environment,
    apiKey,
    webhookSecret,
    monthlyPriceId,
    apiBaseUrl:
      environment === "production"
        ? "https://api.paddle.com"
        : "https://sandbox-api.paddle.com",
  };
}
