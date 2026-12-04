import { NextResponse } from "next/server";
import { currentAuthContext } from "@/features/auth/session";
import { getBillingConfiguration } from "@/features/billing/config";
import { getBillingSnapshot } from "@/features/billing/queries";
import { isSameOriginRequest } from "@/features/billing/request-origin";
import { createCustomerPortal } from "@/features/billing/paddle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "请求来源无效。" }, { status: 403 });
  const context = await currentAuthContext();
  if (!context) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  const config = getBillingConfiguration();
  if (!config.enabled) return NextResponse.json({ error: config.reason }, { status: 503 });
  try {
    const { customer, subscription } = await getBillingSnapshot(`go-user:${context.user.id}`);
    if (!customer) return NextResponse.json({ error: "尚无已关联的订阅客户，请先完成订阅。" }, { status: 409 });
    const url = await createCustomerPortal(config, customer.paddleCustomerId,
      subscription ? [subscription.paddleSubscriptionId] : []);
    return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store, private" } });
  } catch {
    return NextResponse.json({ error: "暂时无法打开客户门户，请稍后重试。" }, { status: 502 });
  }
}
