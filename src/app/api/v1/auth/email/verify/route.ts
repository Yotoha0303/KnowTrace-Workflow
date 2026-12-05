import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { isAuthEnabled, verifyEmailWithGoUserSystem } from "@/features/auth/go-user-system";

const schema = z.object({ token: z.string().trim().min(1).max(512) });

export async function POST(request: NextRequest) {
  if (!isAuthEnabled()) return NextResponse.json({ ok: false, error: { message: "登录功能尚未启用。" } }, { status: 404 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: { message: "验证链接无效或已过期。" } }, { status: 400 });
  const result = await verifyEmailWithGoUserSystem(parsed.data.token);
  if (!result.ok) return NextResponse.json({ ok: false, error: { message: result.message } }, { status: result.status });
  return NextResponse.json({ ok: true });
}
