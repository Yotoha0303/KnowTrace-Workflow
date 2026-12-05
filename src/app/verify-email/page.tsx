import { Suspense } from "react";

import { AuthShell } from "@/components/auth-shell";
import { VerifyEmailForm } from "@/components/email-auth-forms";

export const metadata = { title: "验证邮箱" };

export default function VerifyEmailPage() {
  return <AuthShell><Suspense fallback={<div className="login-card auth-card">正在准备邮箱验证页面……</div>}><VerifyEmailForm /></Suspense></AuthShell>;
}
