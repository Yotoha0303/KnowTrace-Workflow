import { Suspense } from "react";

import { AuthShell } from "@/components/auth-shell";
import { LoginForm } from "@/components/login-form";
import { isRegistrationEnabled } from "@/features/auth/go-user-system";

export default function LoginPage() {
  return (
    <AuthShell>
      <Suspense fallback={<div className="login-card auth-card">正在准备登录页面……</div>}>
        <LoginForm registrationEnabled={isRegistrationEnabled()} />
      </Suspense>
    </AuthShell>
  );
}
