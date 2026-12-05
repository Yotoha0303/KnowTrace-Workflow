"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, LoaderCircle, LogIn } from "lucide-react";

import { PasswordInput } from "@/components/password-input";

export function LoginForm({ registrationEnabled }: { registrationEnabled: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [identifier, setIdentifier] = useState(searchParams.get("identifier") ?? "");
  const [password, setPassword] = useState("");
  const registered = searchParams.get("registered") === "1";
  const passwordChanged = searchParams.get("passwordChanged") === "1";
  const passwordReset = searchParams.get("passwordReset") === "1";
  const registrationDisabled = searchParams.get("registration") === "disabled";
  const [message, setMessage] = useState(
    registered
      ? "账号已创建，请使用新账号登录。"
      : passwordReset
        ? "密码已重置，请使用新密码登录。"
        : passwordChanged
          ? "密码已修改，全部会话已退出，请使用新密码登录。"
        : registrationDisabled
          ? "当前部署未开放注册，请联系管理员创建账号。"
          : "正在检查已有会话……",
  );
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState(false);
  /**
   * 被限流时的剩余秒数。null = 没被锁。
   *
   * 为什么要它：原先锁定时只有一句静态的「请稍后再试」——
   * 用户不知道要等多久，于是反复重试，**而每次重试都在延长自己的锁**。
   * 见 docs/changes/2026-10-01-登录锁定可辨别性.md。
   */
  const [retryAfter, setRetryAfter] = useState<number | null>(null);
  const nextPath = searchParams.get("next");
  const destination = nextPath?.startsWith("/") && !nextPath.startsWith("//")
    ? nextPath
    : "/";

  useEffect(() => {
    let active = true;
    fetch("/api/v1/auth/refresh", {
      method: "POST",
    })
      .then((response) => {
        if (!active) return;
        if (response.ok) {
          router.replace(destination);
          router.refresh();
          return;
        }
        if (!registered && !passwordChanged && !passwordReset && !registrationDisabled) {
          setMessage("");
        }
      })
      .catch(() => {
        if (!active) return;
        setMessage("登录服务暂时不可用，你仍可以稍后重试。");
      });
    return () => {
      active = false;
    };
  }, [destination, passwordChanged, passwordReset, registered, registrationDisabled, router]);

  // 倒计时：每秒减一，到 0 就解除锁定态。
  useEffect(() => {
    if (retryAfter === null || retryAfter <= 0) return;
    const timer = setTimeout(() => setRetryAfter((current) => (current ?? 1) - 1), 1000);
    return () => clearTimeout(timer);
  }, [retryAfter]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!identifier.trim() || !password) return;
    setSubmitting(true);
    setFailed(false);
    setMessage("正在验证账号……");
    try {
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: { message?: string; retryAfterSeconds?: number } }
        | null;
      if (!response.ok) {
        setFailed(true);
        setMessage(payload?.error?.message || "邮箱/用户名或密码不正确，请检查后重试。");
        // 结构化地拿剩余秒数（不解析文案），用于倒计时
        setRetryAfter(payload?.error?.retryAfterSeconds ?? null);
        return;
      }
      setRetryAfter(null);
      router.replace(destination);
      router.refresh();
    } catch {
      setFailed(true);
      setMessage("无法连接登录服务，请稍后重试。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="login-card auth-card" onSubmit={submit}>
      <h1>登录 KnowTrace</h1>
      <p>使用邮箱登录；已有用户名账号也可直接登录。</p>
      <label htmlFor="login-identifier">
        邮箱或用户名
        <input aria-describedby="login-identifier-help" aria-label="邮箱或用户名" autoComplete="username" id="login-identifier" autoFocus inputMode="email" maxLength={255} name="identifier" onChange={(event) => setIdentifier(event.target.value)} placeholder="you@example.com" required value={identifier} />
        <small id="login-identifier-help">老账号可填写原用户名。</small>
      </label>
      <label htmlFor="login-password">
        <span className="auth-label-row">密码 <Link href="/forgot-password">忘记密码？</Link></span>
        <span className="input-with-icon">
          <KeyRound size={16} />
          <PasswordInput autoComplete="current-password" id="login-password" label="密码" maxLength={72} onChange={(event) => setPassword(event.target.value)} required value={password} />
        </span>
      </label>
      <button
        aria-busy={submitting}
        className="button button-primary"
        disabled={submitting || retryAfter !== null}
        type="submit"
      >
        {submitting ? <LoaderCircle className="spin" size={16} /> : <LogIn size={16} />}
        {retryAfter !== null ? `请在 ${retryAfter} 秒后重试` : submitting ? "正在登录…" : "登录"}
      </button>
      <p aria-live="polite" className={`login-message ${failed ? "form-error" : ""}`}>{message}</p>
      {registrationEnabled ? (
        <Link className="auth-switch-link" href="/register">没有账号？创建账号</Link>
      ) : null}
    </form>
  );
}
