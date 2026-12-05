import { AuthShell } from "@/components/auth-shell";
import { ForgotPasswordForm } from "@/components/email-auth-forms";

export const metadata = { title: "找回密码" };

export default function ForgotPasswordPage() {
  return <AuthShell><ForgotPasswordForm /></AuthShell>;
}
