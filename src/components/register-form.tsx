"use client";

import Link from "next/link";
import { useActionState } from "react";
import { KeyRound, LoaderCircle, UserPlus } from "lucide-react";

import {
  registerAccountAction,
  type AccountActionState,
} from "@/app/account/actions";
import { BrandMark } from "@/components/brand-mark";
import { PasswordInput } from "@/components/password-input";

const initialState: AccountActionState = { status: "idle", message: "" };

export function RegisterForm() {
  const [state, formAction, pending] = useActionState(
    registerAccountAction,
    initialState,
  );

  return (
    <form action={formAction} className="login-card">
      <BrandMark />
      <h1>创建账号</h1>
      <p>使用邮箱注册，验证后即可用邮箱登录和找回密码。</p>

      <label>
        邮箱 <small>必填，用于登录、验证账号和找回密码</small>
        <input autoComplete="email" autoFocus inputMode="email" maxLength={254} name="email" placeholder="you@example.com" required type="email" />
        <FieldError errors={state.fieldErrors?.email} />
      </label>
      <label>
        用户名 <small>必填，3–64 个字符，也可用于登录</small>
        <input autoComplete="username" maxLength={64} minLength={3} name="username" required />
        <FieldError errors={state.fieldErrors?.username} />
      </label>
      <label>
        密码 <small>至少 12 个字符</small>
        <span className="input-with-icon">
          <KeyRound size={16} />
          <PasswordInput autoComplete="new-password" label="密码" minLength={12} name="password" required />
        </span>
        <FieldError errors={state.fieldErrors?.password} />
      </label>
      <label>
        确认密码 <small>必填，必须与上方一致</small>
        <span className="input-with-icon">
          <KeyRound size={16} />
          <PasswordInput autoComplete="new-password" label="确认密码" minLength={12} name="passwordConfirm" required />
        </span>
        <FieldError errors={state.fieldErrors?.passwordConfirm} />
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

function FieldError({ errors }: { errors?: string[] }) {
  return errors?.[0] ? <small className="field-error">{errors[0]}</small> : null;
}
