"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { KeyRound, LoaderCircle, UserPlus } from "lucide-react";

import {
  registerAccountAction,
  type AccountActionState,
} from "@/app/account/actions";
import { PasswordInput } from "@/components/password-input";

const initialState: AccountActionState = { status: "idle", message: "" };

export function RegisterForm() {
  const [state, formAction, pending] = useActionState(
    registerAccountAction,
    initialState,
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const emailError = state.fieldErrors?.email?.[0];
  const passwordError = state.fieldErrors?.password?.[0];

  return (
    <form action={formAction} className="login-card auth-card">
      <h1>创建账号</h1>
      <p>只填邮箱和密码。用户名会根据邮箱自动生成，昵称之后可在账户中心修改。</p>

      <label htmlFor="register-email">
        邮箱
        <input
          aria-describedby={emailError ? "register-email-error" : "register-email-help"}
          aria-invalid={Boolean(emailError)}
          autoComplete="email"
          autoFocus
          id="register-email"
          inputMode="email"
          maxLength={254}
          name="email"
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          required
          type="email"
          value={email}
        />
        <small id="register-email-help">用于登录、验证账号和找回密码</small>
        {emailError ? <small className="field-error" id="register-email-error">{emailError}</small> : null}
      </label>
      <label htmlFor="register-password">
        密码
        <span className="input-with-icon">
          <KeyRound aria-hidden="true" size={16} />
          <PasswordInput
            aria-describedby={passwordError ? "register-password-error" : "register-password-help"}
            aria-invalid={Boolean(passwordError)}
            autoComplete="new-password"
            id="register-password"
            label="密码"
            maxLength={72}
            minLength={12}
            name="password"
            onChange={(event) => setPassword(event.target.value)}
            required
            value={password}
          />
        </span>
        <small id="register-password-help">至少 12 个字符，可使用密码管理器生成</small>
        {passwordError ? <small className="field-error" id="register-password-error">{passwordError}</small> : null}
      </label>

      <button aria-busy={pending} className="button button-primary" disabled={pending} type="submit">
        {pending ? <LoaderCircle className="spin" size={16} /> : <UserPlus size={16} />}
        {pending ? "正在创建账号…" : "创建账号并发送验证邮件"}
      </button>
      <p aria-live="polite" className={`login-message ${state.status === "error" ? "form-error" : ""}`}>
        {state.message}
      </p>
      <Link className="auth-switch-link" href="/login">已有账号？返回登录</Link>
    </form>
  );
}
