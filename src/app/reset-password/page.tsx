import { Suspense } from "react";

import { ResetPasswordForm } from "@/components/email-auth-forms";

export const metadata = { title: "重置密码" };

export default function ResetPasswordPage() {
  return <main className="login-page"><Suspense fallback={<div className="login-card">正在准备重置密码页面……</div>}><ResetPasswordForm /></Suspense></main>;
}
