import { NextResponse } from "next/server";
import { getBillingConfiguration } from "@/features/billing/config";
import { applySubscriptionEvent } from "@/features/billing/queries";
import { parsePaddleSubscriptionEvent, verifyPaddleSignature } from "@/features/billing/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const config = getBillingConfiguration();
  if (!config.enabled) return NextResponse.json({ error: "Webhook 未启用。" }, { status: 503 });
  const rawBody = await request.text();
  if (rawBody.length > 1_000_000) return NextResponse.json({ error: "请求无效。" }, { status: 413 });
  if (!verifyPaddleSignature(rawBody, request.headers.get("paddle-signature"), config.webhookSecret)) {
    return NextResponse.json({ error: "签名无效。" }, { status: 401 });
  }
  const event = parsePaddleSubscriptionEvent(rawBody);
  if (!event) return NextResponse.json({ error: "事件格式无效。" }, { status: 400 });
  try {
    await applySubscriptionEvent(event, config.monthlyPriceId);
    return NextResponse.json({ received: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "暂时无法处理事件。" }, { status: 500 });
  }
}
