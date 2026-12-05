"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { KeyRound, LoaderCircle, MailCheck } from "lucide-react";

import { BrandMark } from "@/components/brand-mark";
import { PasswordInput } from "@/components/password-input";

async function postJSON(path: string, body: unknown) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
  return { response, payload };
}

export function VerifyEmailForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const email = searchParams.get("email") ?? "";
  const delivery = searchParams.get("delivery") ?? "";
  const attempted = useRef(false);
  const [state, setState] = useState<"sent" | "verifying" | "success" | "error">(
    token ? "verifying" : "sent",
  );
  const [message, setMessage] = useState(() => {
    if (token) return "正在验证邮箱…";
    if (delivery === "sent") return `验证邮件已发送至 ${email}。打开邮件中的链接完成验证，链接 24 小时内有效。`;
    if (delivery === "not_configured") return "账号已创建，但邮件服务尚未配置，验证邮件未发送。你可以先登录，再到账户中心重新发送。";
    if (delivery === "failed") return "账号已创建，但验证邮件发送失败。你可以先登录，再到账户中心重新发送。";
    return "打开验证邮件中的链接完成邮箱验证。";
  });

  useEffect(() => {
    if (!token || attempted.current) return;
    attempted.current = true;
    window.history.replaceState(null, "", "/verify-email");
    postJSON("/api/v1/auth/email/verify", { token })
      .then(({ response, payload }) => {
        if (response.ok) {
          setState("success");
          setMessage("邮箱验证成功，现在可以使用邮箱登录和找回密码。");
        } else {
          setState("error");
          setMessage(payload?.error?.message || "此链接无法使用，可能已过期或已经使用。");
        }
      })
      .catch(() => {
        setState("error");
        setMessage("无法连接登录服务，请稍后重试。");
      });
  }, [token]);

  return (
    <section className="login-card">
      <BrandMark />
      <h1>{state === "success" ? "邮箱验证成功" : state === "error" ? "此链接无法使用" : "验证你的邮箱"}</h1>
      <p aria-live="polite" className={state === "error" ? "form-error" : "login-message"}>{message}</p>
      {state === "sent" ? <p>没收到时请检查垃圾邮件箱。未验证邮箱不能用于找回密码。</p> : null}
      <Link className="button button-primary auth-primary-link" href={email ? `/login?identifier=${encodeURIComponent(email)}` : "/login"}>
        <MailCheck size={16} />{state === "success" ? "去登录" : "先登录"}
      </Link>
      <Link className="auth-switch-link" href="/forgot-password">忘记密码？</Link>
    </section>
  );
}

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const { response, payload } = await postJSON("/api/v1/auth/password/forgot", { email });
      if (!response.ok) {
        setMessage(payload?.error?.message || "邮件服务暂不可用，请稍后重试。");
        return;
      }
      setSent(true);
      setMessage("如果该邮箱已注册并完成验证，你会收到重置邮件。链接 1 小时内有效。");
    } catch {
      setMessage("无法连接登录服务，请稍后重试。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="login-card" onSubmit={submit}>
      <BrandMark />
      <h1>找回密码</h1>
      <p>输入已验证的注册邮箱，我们会发送重置链接。</p>
      <label>
        邮箱
        <input autoComplete="email" autoFocus inputMode="email" maxLength={254} name="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
      </label>
      <button aria-busy={submitting} className="button button-primary" disabled={submitting} type="submit">
        {submitting ? <LoaderCircle className="spin" size={16} /> : <MailCheck size={16} />}
        {submitting ? "正在发送…" : sent ? "重新发送重置邮件" : "发送重置邮件"}
      </button>
      <p aria-live="polite" className="login-message">{message}</p>
      <p>尚未绑定邮箱的账号无法通过邮件找回，请先使用原用户名登录后到账户中心添加邮箱。</p>
      <Link className="auth-switch-link" href="/login">返回登录</Link>
    </form>
  );
}

export function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState(token ? "" : "重置链接无效或已过期，请重新发送重置邮件。");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const { response, payload } = await postJSON("/api/v1/auth/password/reset", { token, newPassword: password });
      if (!response.ok) {
        setMessage(payload?.error?.message || "重置链接无效或已过期，请重新发送重置邮件。");
        return;
      }
      router.replace("/login?passwordReset=1");
    } catch {
      setMessage("无法连接登录服务，请稍后重试。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="login-card" onSubmit={submit}>
      <BrandMark />
      <h1>设置新密码</h1>
      <p>保存后，其他设备需要重新登录。</p>
      <label>
        新密码 <small>至少 12 个字符</small>
        <span className="input-with-icon">
          <KeyRound size={16} />
          <PasswordInput autoComplete="new-password" label="新密码" minLength={12} name="newPassword" onChange={(event) => setPassword(event.target.value)} required value={password} />
        </span>
      </label>
      <button aria-busy={submitting} className="button button-primary" disabled={submitting || !token} type="submit">
        {submitting ? <LoaderCircle className="spin" size={16} /> : <KeyRound size={16} />}
        {submitting ? "正在保存…" : "保存新密码"}
      </button>
      <p aria-live="polite" className="login-message">{message}</p>
      <Link className="auth-switch-link" href="/forgot-password">重新发送重置邮件</Link>
      <Link className="auth-switch-link" href="/login">返回登录</Link>
    </form>
  );
}
