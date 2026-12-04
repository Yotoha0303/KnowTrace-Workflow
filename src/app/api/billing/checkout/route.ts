import { NextResponse } from "next/server";
import { currentAuthContext } from "@/features/auth/session";
import { getBillingConfiguration } from "@/features/billing/config";
import { actorHasPaidEntitlement } from "@/features/billing/queries";
import { isSameOriginRequest } from "@/features/billing/request-origin";
import { createMonthlyCheckout } from "@/features/billing/paddle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "请求来源无效。" }, { status: 403 });
  const context = await currentAuthContext();
  if (!context) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  const config = getBillingConfiguration();
  if (!config.enabled) return NextResponse.json({ error: config.reason }, { status: 503 });
  const actorId = `go-user:${context.user.id}`;
  try {
    if (await actorHasPaidEntitlement(actorId, config.monthlyPriceId)) {
      return NextResponse.json({ error: "当前订阅仍有效。" }, { status: 409 });
    }
    const url = await createMonthlyCheckout(config, actorId);
    return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "暂时无法创建订阅结账，请稍后重试。" }, { status: 502 });
  }
}
