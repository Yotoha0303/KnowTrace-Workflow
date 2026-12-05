import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  assignGoUserRoles,
  authServiceBaseURL,
  listGoPermissions,
  listGoRoles,
  forgotPasswordWithGoUserSystem,
  loginWithGoUserSystem,
  registerWithGoUserSystem,
  resendGoUserEmailVerification,
  resetPasswordWithGoUserSystem,
  updateGoUserEmail,
  verifyEmailWithGoUserSystem,
  updateGoUserPassword,
  updateGoUserProfile,
} from "./go-user-system";

const loginData = {
  access_token: "access.jwt",
  access_token_expires_in: 900,
  refresh_token_expires_in: 604800,
  user: {
    id: 7,
    username: "yotoha",
    email: "yotoha@example.com",
    email_verified: true,
    nickname: "Yotoha",
    status: 1,
  },
};

describe("go-user-system client", () => {
  beforeEach(() => {
    vi.stubEnv("AUTH_SERVICE_URL", "http://127.0.0.1:8082/");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("normalizes the configured service root", () => {
    expect(authServiceBaseURL()).toBe("http://127.0.0.1:8082");
  });

  it("rejects credential-bearing service URLs", () => {
    vi.stubEnv("AUTH_SERVICE_URL", "http://user:secret@127.0.0.1:8082");
    expect(() => authServiceBaseURL()).toThrow(/无凭据/);
  });

  it("parses the access session and rotated refresh cookie", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: 0, msg: "ok", data: loginData }), {
        status: 200,
        headers: { "set-cookie": "refresh_token=refresh.jwt; Path=/api/v1/auth; HttpOnly" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await loginWithGoUserSystem({ identifier: "yotoha@example.com", password: "secret" });

    expect(result).toEqual({ ok: true, data: loginData, refreshToken: "refresh.jwt" });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:8082/api/v1/auth/login",
      expect.objectContaining({ method: "POST", cache: "no-store", redirect: "error" }),
    );
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(String(init.body))).toEqual({
      identifier: "yotoha@example.com",
      username: "yotoha@example.com",
      password: "secret",
    });
  });

  // ---- 2026-10-01 新增：登录必须转发真实客户端 IP（docs/19 的 D-08）----
  // 不转发时认证服务只能看到应用容器地址，所有用户共用一个限流桶，
  // 任一来源失败 20 次会让全站 15 分钟内都登不进去。

  it("forwards the real client IP so login rate limiting is per-source", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: 0, msg: "ok", data: loginData }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await loginWithGoUserSystem({ identifier: "yotoha@example.com", password: "secret" }, "203.0.113.9");

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["x-forwarded-for"]).toBe("203.0.113.9");
  });

  it("omits the forwarding header when no client IP is known", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: 0, msg: "ok", data: loginData }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await loginWithGoUserSystem({ identifier: "yotoha@example.com", password: "secret" });
    await loginWithGoUserSystem({ identifier: "yotoha@example.com", password: "secret" }, "   ");

    for (const call of fetchMock.mock.calls) {
      const headers = ((call[1] as RequestInit).headers ?? {}) as Record<string, string>;
      // 空值不能变成空串头 —— 那会让下游把「未知」当成一个具体来源
      expect(headers["x-forwarded-for"]).toBeUndefined();
    }
  });

  it("fails closed on malformed upstream responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 }),
    ));

    await expect(loginWithGoUserSystem({ identifier: "u", password: "p" })).resolves.toMatchObject({
      ok: false,
      status: 502,
    });
  });

  it("reports an unavailable upstream without leaking the network error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("private upstream detail")));

    await expect(loginWithGoUserSystem({ identifier: "u", password: "p" })).resolves.toEqual({
      ok: false,
      status: 503,
      code: null,
      message: "登录服务暂时不可用，请稍后重试。",
    });
  });

  it("maps the complete account and RBAC contract to go-user-system", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      const data = url.endsWith("/auth/register")
        ? { user: { id: 8, username: "new-user", email: "new@example.com", email_verified: false, nickname: "new-user", status: 1 }, email_delivery: { status: "sent", email: "new@example.com" } }
        : url.endsWith("/users/me/email") || url.endsWith("/users/me/email/verification")
          ? { email: "new@example.com", email_verified: false, delivery_status: "sent" }
          : url.endsWith("/password/forgot")
            ? { accepted: true }
            : url.endsWith("/admin/roles")
        ? [{ id: 1, code: "user", name: "普通用户" }]
        : url.endsWith("/admin/permissions")
          ? [{ id: 1, code: "profile:read", name: "读取资料", method: "GET", path: "/api/v1/users/me" }]
          : null;
      return new Response(JSON.stringify({ code: 0, msg: "ok", data }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(registerWithGoUserSystem({ username: "new-user", email: "new@example.com", password: "long-password" })).resolves.toMatchObject({ ok: true });
    await expect(updateGoUserProfile("access.jwt", { nickname: "新昵称" })).resolves.toMatchObject({ ok: true });
    await expect(updateGoUserPassword("access.jwt", { old_password: "old-password", new_password: "new-password" })).resolves.toMatchObject({ ok: true });
    await expect(verifyEmailWithGoUserSystem("token")).resolves.toMatchObject({ ok: true });
    await expect(forgotPasswordWithGoUserSystem("new@example.com")).resolves.toMatchObject({ ok: true });
    await expect(resetPasswordWithGoUserSystem({ token: "token", new_password: "new-long-password" })).resolves.toMatchObject({ ok: true });
    await expect(updateGoUserEmail("access.jwt", { email: "new@example.com", current_password: "long-password" })).resolves.toMatchObject({ ok: true });
    await expect(resendGoUserEmailVerification("access.jwt")).resolves.toMatchObject({ ok: true });
    await expect(listGoRoles("access.jwt")).resolves.toMatchObject({ ok: true, data: [{ code: "user" }] });
    await expect(listGoPermissions("access.jwt")).resolves.toMatchObject({ ok: true, data: [{ code: "profile:read" }] });
    await expect(assignGoUserRoles("access.jwt", 12, ["user", "admin"])).resolves.toMatchObject({ ok: true });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:8082/api/v1/users/me/profile",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ nickname: "新昵称" }),
        headers: expect.objectContaining({ authorization: "Bearer access.jwt" }),
      }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:8082/api/v1/users/me/update/password",
      expect.objectContaining({ method: "PATCH" }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:8082/api/v1/admin/users/12/roles",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ role_codes: ["user", "admin"] }),
      }),
    );
  });
});
