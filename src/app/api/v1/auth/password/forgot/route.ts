import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { forgotPasswordWithGoUserSystem, isAuthEnabled } from "@/features/auth/go-user-system";

const schema = z.object({ email: z.string().trim().email().max(254) });

export async function POST(request: NextRequest) {
  if (!isAuthEnabled()) return NextResponse.json({ ok: false, error: { message: "登录功能尚未启用。" } }, { status: 404 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: { message: "请输入有效邮箱。" } }, { status: 400 });
  const result = await forgotPasswordWithGoUserSystem(parsed.data.email);
  if (!result.ok) return NextResponse.json({ ok: false, error: { message: result.message } }, { status: result.status });
  return NextResponse.json({ ok: true });
}
