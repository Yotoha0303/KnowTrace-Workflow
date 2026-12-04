CREATE TABLE "billing_customers" (
  "actor_id" varchar(100) PRIMARY KEY NOT NULL,
  "paddle_customer_id" varchar(100) NOT NULL UNIQUE,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "billing_subscriptions" (
  "paddle_subscription_id" varchar(100) PRIMARY KEY NOT NULL,
  "actor_id" varchar(100) NOT NULL,
  "paddle_customer_id" varchar(100) NOT NULL,
  "paddle_price_id" varchar(100) NOT NULL,
  "paddle_product_id" varchar(100),
  "status" varchar(40) NOT NULL,
  "current_period_start" timestamptz,
  "current_period_end" timestamptz,
  "scheduled_change" jsonb,
  "last_event_occurred_at" timestamptz NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "billing_subscriptions_actor_event_idx" ON "billing_subscriptions" ("actor_id", "last_event_occurred_at");
--> statement-breakpoint
CREATE TABLE "billing_webhook_events" (
  "event_id" varchar(100) PRIMARY KEY NOT NULL,
  "event_type" varchar(100) NOT NULL,
  "occurred_at" timestamptz NOT NULL,
  "processed_at" timestamptz NOT NULL DEFAULT now()
);
