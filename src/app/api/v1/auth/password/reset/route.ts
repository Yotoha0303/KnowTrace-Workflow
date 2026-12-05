import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { isAuthEnabled, resetPasswordWithGoUserSystem } from "@/features/auth/go-user-system";

const schema = z.object({
  token: z.string().trim().min(1).max(512),
  newPassword: z.string().min(12).refine((value) => Buffer.byteLength(value, "utf8") <= 72),
});

export async function POST(request: NextRequest) {
  if (!isAuthEnabled()) return NextResponse.json({ ok: false, error: { message: "登录功能尚未启用。" } }, { status: 404 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: { message: "新密码至少需要 12 个字符，且不能超过 72 字节。" } }, { status: 400 });
  const result = await resetPasswordWithGoUserSystem({ token: parsed.data.token, new_password: parsed.data.newPassword });
  if (!result.ok) return NextResponse.json({ ok: false, error: { message: result.message } }, { status: result.status });
  return NextResponse.json({ ok: true });
}
