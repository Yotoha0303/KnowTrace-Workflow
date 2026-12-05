import { Suspense } from "react";

import { VerifyEmailForm } from "@/components/email-auth-forms";

export const metadata = { title: "验证邮箱" };

export default function VerifyEmailPage() {
  return <main className="login-page"><Suspense fallback={<div className="login-card">正在准备邮箱验证页面……</div>}><VerifyEmailForm /></Suspense></main>;
}
