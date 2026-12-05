import { Suspense } from "react";

import { AuthShell } from "@/components/auth-shell";
import { ResetPasswordForm } from "@/components/email-auth-forms";

export const metadata = { title: "重置密码" };

export default function ResetPasswordPage() {
  return <AuthShell><Suspense fallback={<div className="login-card auth-card">正在准备重置密码页面……</div>}><ResetPasswordForm /></Suspense></AuthShell>;
}
