// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ForgotPasswordForm, VerifyEmailForm } from "./email-auth-forms";
import { LoginForm } from "./login-form";
import { RegisterForm } from "./register-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams("email=person%40example.com&delivery=sent"),
}));

describe("email-first authentication UI", () => {
  afterEach(() => cleanup());
  it("uses one email-or-username login field and exposes password recovery", () => {
    render(<LoginForm registrationEnabled />);
    expect(screen.getByLabelText(/邮箱或用户名/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "忘记密码？" }).getAttribute("href")).toBe("/forgot-password");
    expect(screen.getByText(/已有用户名账号也可直接登录/)).toBeTruthy();
    expect((screen.getByLabelText(/邮箱或用户名/) as HTMLInputElement).autocomplete).toBe("username");
    expect((screen.getByLabelText(/^密码/) as HTMLInputElement).autocomplete).toBe("current-password");
  });

  it("registers with only email and password", () => {
    const { container } = render(<RegisterForm />);
    const email = screen.getByLabelText(/邮箱/) as HTMLInputElement;
    const password = screen.getByLabelText(/^密码/) as HTMLInputElement;
    expect(email.required).toBe(true);
    expect(email.type).toBe("email");
    expect(email.autocomplete).toBe("email");
    expect(password.autocomplete).toBe("new-password");
    expect(container.querySelector('input[name="username"]')).toBeNull();
    expect(container.querySelector('input[name="passwordConfirm"]')).toBeNull();
    expect(screen.getByText(/用户名会根据邮箱自动生成/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /创建账号并发送验证邮件/ })).toBeTruthy();
  });

  it("shows the sent verification state without claiming password recovery is available", () => {
    render(<VerifyEmailForm />);
    expect(screen.getByRole("heading", { name: "验证你的邮箱" })).toBeTruthy();
    expect(screen.getByText(/person@example.com/)).toBeTruthy();
    expect(screen.getByText(/未验证邮箱不能用于找回密码/)).toBeTruthy();
  });

  it("explains the legacy-account fallback on forgot password", () => {
    render(<ForgotPasswordForm />);
    expect(screen.getByLabelText(/邮箱/)).toBeTruthy();
    expect(screen.getByText(/尚未绑定邮箱的账号无法通过邮件找回/)).toBeTruthy();
  });
});
