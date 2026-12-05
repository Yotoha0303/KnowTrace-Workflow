import { ForgotPasswordForm } from "@/components/email-auth-forms";

export const metadata = { title: "找回密码" };

export default function ForgotPasswordPage() {
  return <main className="login-page"><ForgotPasswordForm /></main>;
}
