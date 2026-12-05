import { z } from "zod";

export const ACCESS_TOKEN_COOKIE = "knowtrace_workflow_access_token";
export const REFRESH_TOKEN_COOKIE = "refresh_token";

const authUserSchema = z.object({
  id: z.number().int().positive(),
  username: z.string().min(1).max(255),
  email: z.string().email().max(254).nullable().optional().default(null),
  email_verified: z.boolean().optional().default(false),
  nickname: z.string().max(255),
  status: z.number().int(),
  last_login_at: z.string().optional(),
});

const accessSessionSchema = z.object({
  access_token: z.string().min(1),
  access_token_expires_in: z.number().int().positive(),
  refresh_token_expires_in: z.number().int().positive(),
});

const loginSessionSchema = accessSessionSchema.extend({
  user: authUserSchema,
});

const emailDeliverySchema = z.object({
  status: z.enum(["sent", "failed", "not_configured", "not_required", "already_verified"]),
  email: z.string().email().nullable(),
});
const registerResultSchema = z.object({ user: authUserSchema, email_delivery: emailDeliverySchema });
const emailStatusSchema = z.object({
  email: z.string().email().nullable(),
  email_verified: z.boolean(),
  delivery_status: emailDeliverySchema.shape.status,
});
const forgotPasswordSchema = z.object({ accepted: z.boolean() });

const authorizationSchema = z.object({
  role_codes: z.array(z.string()),
  permission_codes: z.array(z.string()),
});

const roleSchema = z.object({
  id: z.number().int().positive(),
  code: z.string().min(1).max(64),
  name: z.string().min(1).max(64),
});

const permissionSchema = z.object({
  id: z.number().int().positive(),
  code: z.string().min(1).max(128),
  name: z.string().min(1).max(64),
  method: z.string().min(1).max(16),
  path: z.string().min(1).max(255),
});

const envelopeSchema = z.object({
  code: z.number().int(),
  msg: z.string(),
  data: z.unknown(),
});

export type AuthUser = z.infer<typeof authUserSchema>;
export type AccessSession = z.infer<typeof accessSessionSchema>;
export type LoginSession = z.infer<typeof loginSessionSchema>;
export type RegisterResult = z.infer<typeof registerResultSchema>;
export type EmailStatus = z.infer<typeof emailStatusSchema>;
export type AuthorizationInfo = z.infer<typeof authorizationSchema>;
export type Role = z.infer<typeof roleSchema>;
export type Permission = z.infer<typeof permissionSchema>;

export const GO_PERMISSION = {
  profileRead: "profile:read",
  profileUpdate: "profile:update",
  passwordUpdate: "password:update",
  adminRolesRead: "admin:roles:read",
  adminPermissionsRead: "admin:permissions:read",
  adminUserRolesUpdate: "admin:user_roles:update",
} as const;

export type GoAuthResult<T> =
  | { ok: true; data: T; refreshToken: string | null }
  | {
      ok: false;
      status: number;
      code: number | null;
      message: string;
      /**
       * 上游在触发登录限流时给出的 `Retry-After`（秒）。
       * 其它失败为 null。
       *
       * 为什么要带出来：BFF 原先**完全没接**这个头，前端因此不知道要等多久，
       * 只能说一句「请稍后再试」——用户于是反复重试，**每次重试都在延长自己的锁**。
       * 见 docs/changes/2026-10-01-登录锁定可辨别性.md。
       */
      retryAfterSeconds?: number | null;
    };

export function isAuthEnabled(): boolean {
  return process.env.AUTH_ENABLED === "true";
}

export function isRegistrationEnabled(): boolean {
  return isAuthEnabled() && process.env.AUTH_REGISTRATION_ENABLED === "true";
}

export function authServiceBaseURL(): string {
  const raw = process.env.AUTH_SERVICE_URL?.trim();
  if (!raw) return "http://host.docker.internal:8082";
  const parsed = new URL(raw);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error("AUTH_SERVICE_URL 必须是无凭据的 HTTP(S) 地址。");
  }
  parsed.pathname = parsed.pathname.replace(/\/$/, "");
  parsed.search = "";
  parsed.hash = "";
  return parsed.toString().replace(/\/$/, "");
}

async function requestGoUserSystem<T>(
  path: string,
  dataSchema: z.ZodType<T>,
  init: RequestInit = {},
): Promise<GoAuthResult<T>> {
  let response: Response;
  try {
    response = await fetch(`${authServiceBaseURL()}${path}`, {
      ...init,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
      headers: {
        accept: "application/json",
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch {
    return {
      ok: false,
      status: 503,
      code: null,
      message: "登录服务暂时不可用，请稍后重试。",
    };
  }

  const parsedEnvelope = envelopeSchema.safeParse(
    await response.json().catch(() => null),
  );
  if (!parsedEnvelope.success) {
    return {
      ok: false,
      status: 502,
      code: null,
      message: "登录服务返回了无法识别的响应。",
    };
  }
  if (!response.ok || parsedEnvelope.data.code !== 0) {
    // 上游只在限流时设 Retry-After；解析失败当 null，不要因为一个头把整次请求判死。
    const retryAfterRaw = response.headers.get("retry-after");
    const retryAfterSeconds = retryAfterRaw ? Number.parseInt(retryAfterRaw, 10) : null;
    return {
      ok: false,
      status: response.status,
      code: parsedEnvelope.data.code,
      message: parsedEnvelope.data.msg || "登录服务请求失败。",
      retryAfterSeconds:
        retryAfterSeconds !== null && Number.isFinite(retryAfterSeconds)
          ? retryAfterSeconds
          : null,
    };
  }

  const parsedData = dataSchema.safeParse(parsedEnvelope.data.data);
  if (!parsedData.success) {
    return {
      ok: false,
      status: 502,
      code: null,
      message: "登录服务响应缺少必要字段。",
    };
  }
  const setCookie = response.headers.get("set-cookie") ?? "";
  const refreshTokenMatch = setCookie.match(
    /(?:^|,\s*)refresh_token=([^;]*)/i,
  );
  return {
    ok: true,
    data: parsedData.data,
    refreshToken: refreshTokenMatch
      ? decodeURIComponent(refreshTokenMatch[1])
      : null,
  };
}

export function loginWithGoUserSystem(
  input: {
    identifier: string;
    password: string;
  },
  /**
   * 真实客户端 IP，由调用方从入站请求取得。
   *
   * 为什么必须转发：认证服务的登录限流是**按 IP 计数**的
   * （`accountLimit: 5` / `ipLimit: 20`）。不转发时认证服务只能看到
   * **应用容器的地址**，于是所有用户共用一个桶 ——
   * 任一来源失败 20 次会让全站 15 分钟内都登不进去，包括密码正确的用户。
   * 见 docs/19-product-defect-inventory.md 的 D-08。
   *
   * 注意：认证侧只有在本服务被列进 `trustedProxies` 时才会采信这个头
   * （见 `.env` 的 `AUTH_TRUSTED_PROXIES`）。两处必须同时成立。
   */
  clientIp?: string | null,
): Promise<GoAuthResult<LoginSession>> {
  const forwardedIp = clientIp?.trim();
  return requestGoUserSystem(
    "/api/v1/auth/login",
    loginSessionSchema,
    {
      method: "POST",
      body: JSON.stringify({ ...input, username: input.identifier }),
      ...(forwardedIp ? { headers: { "x-forwarded-for": forwardedIp } } : {}),
    },
  );
}

export function registerWithGoUserSystem(input: {
  username?: string;
  email: string;
  password: string;
}): Promise<GoAuthResult<RegisterResult>> {
  return requestGoUserSystem(
    "/api/v1/auth/register",
    registerResultSchema,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function verifyEmailWithGoUserSystem(token: string): Promise<GoAuthResult<null>> {
  return requestGoUserSystem("/api/v1/auth/email/verify", z.null(), {
    method: "POST", body: JSON.stringify({ token }),
  });
}

export function forgotPasswordWithGoUserSystem(email: string): Promise<GoAuthResult<{ accepted: boolean }>> {
  return requestGoUserSystem("/api/v1/auth/password/forgot", forgotPasswordSchema, {
    method: "POST", body: JSON.stringify({ email }),
  });
}

export function resetPasswordWithGoUserSystem(input: { token: string; new_password: string }): Promise<GoAuthResult<null>> {
  return requestGoUserSystem("/api/v1/auth/password/reset", z.null(), {
    method: "POST", body: JSON.stringify(input),
  });
}

export function updateGoUserEmail(accessToken: string, input: { email: string; current_password: string }): Promise<GoAuthResult<EmailStatus>> {
  return requestGoUserSystem("/api/v1/users/me/email", emailStatusSchema, {
    method: "PUT", body: JSON.stringify(input), headers: { authorization: `Bearer ${accessToken}` },
  });
}

export function resendGoUserEmailVerification(accessToken: string): Promise<GoAuthResult<EmailStatus>> {
  return requestGoUserSystem("/api/v1/users/me/email/verification", emailStatusSchema, {
    method: "POST", headers: { authorization: `Bearer ${accessToken}` },
  });
}

export function refreshWithGoUserSystem(
  refreshToken: string,
): Promise<GoAuthResult<AccessSession>> {
  return requestGoUserSystem(
    "/api/v1/auth/refresh",
    accessSessionSchema,
    {
      method: "POST",
      headers: { cookie: `${REFRESH_TOKEN_COOKIE}=${refreshToken}` },
    },
  );
}

export function logoutFromGoUserSystem(input: {
  accessToken?: string;
  refreshToken: string;
}): Promise<GoAuthResult<null>> {
  return requestGoUserSystem(
    "/api/v1/auth/logout",
    z.null(),
    {
      method: "POST",
      headers: {
        cookie: `${REFRESH_TOKEN_COOKIE}=${input.refreshToken}`,
        ...(input.accessToken
          ? { authorization: `Bearer ${input.accessToken}` }
          : {}),
      },
    },
  );
}

export function getGoUser(
  accessToken: string,
): Promise<GoAuthResult<AuthUser>> {
  return requestGoUserSystem("/api/v1/users/me", authUserSchema, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
}

export function getGoAuthorization(
  accessToken: string,
): Promise<GoAuthResult<AuthorizationInfo>> {
  return requestGoUserSystem(
    "/api/v1/users/me/authorization",
    authorizationSchema,
    { headers: { authorization: `Bearer ${accessToken}` } },
  );
}

export function updateGoUserProfile(
  accessToken: string,
  input: { nickname: string },
): Promise<GoAuthResult<null>> {
  return requestGoUserSystem(
    "/api/v1/users/me/profile",
    z.null(),
    {
      method: "PUT",
      body: JSON.stringify(input),
      headers: { authorization: `Bearer ${accessToken}` },
    },
  );
}

export function updateGoUserPassword(
  accessToken: string,
  input: { old_password: string; new_password: string },
): Promise<GoAuthResult<null>> {
  return requestGoUserSystem(
    "/api/v1/users/me/update/password",
    z.null(),
    {
      method: "PATCH",
      body: JSON.stringify(input),
      headers: { authorization: `Bearer ${accessToken}` },
    },
  );
}

export function listGoRoles(
  accessToken: string,
): Promise<GoAuthResult<Role[]>> {
  return requestGoUserSystem("/api/v1/admin/roles", z.array(roleSchema), {
    headers: { authorization: `Bearer ${accessToken}` },
  });
}

export function listGoPermissions(
  accessToken: string,
): Promise<GoAuthResult<Permission[]>> {
  return requestGoUserSystem(
    "/api/v1/admin/permissions",
    z.array(permissionSchema),
    { headers: { authorization: `Bearer ${accessToken}` } },
  );
}

export function assignGoUserRoles(
  accessToken: string,
  userId: number,
  roleCodes: string[],
): Promise<GoAuthResult<null>> {
  return requestGoUserSystem(
    `/api/v1/admin/users/${userId}/roles`,
    z.null(),
    {
      method: "PUT",
      body: JSON.stringify({ role_codes: roleCodes }),
      headers: { authorization: `Bearer ${accessToken}` },
    },
  );
}

export function authCookieSecure(): boolean {
  return process.env.AUTH_COOKIE_SECURE === "true";
}
