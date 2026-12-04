import "server-only";

import { lookup } from "node:dns/promises";

import {
  isPublicIPAddress,
  normalizeCustomAIBaseURL,
} from "@/features/ai-processing/connection";
import { AppError } from "@/shared/errors/app-error";

type LookupResult = { address: string; family: number };
type LookupFunction = (
  hostname: string,
  options: { all: true; verbatim: true },
) => Promise<LookupResult[]>;
type FetchFunction = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

function isIPLiteral(hostname: string): boolean {
  return hostname.includes(":") || /^\d+\.\d+\.\d+\.\d+$/.test(hostname);
}

export async function assertCustomAIHostnameResolvesPublic(
  hostname: string,
  lookupFunction: LookupFunction = lookup,
) {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (isIPLiteral(normalized)) {
    if (!isPublicIPAddress(normalized)) {
      throw new AppError(
        "AI_CUSTOM_URL_NOT_ALLOWED",
        "自定义 API 地址解析到了非公网地址，已拒绝请求。",
      );
    }
    return;
  }

  let addresses: LookupResult[];
  try {
    addresses = await lookupFunction(normalized, { all: true, verbatim: true });
  } catch {
    throw new AppError(
      "AI_CUSTOM_DNS_FAILED",
      "自定义 API 域名解析失败，已拒绝请求。",
    );
  }
  if (
    addresses.length === 0 ||
    addresses.some(({ address }) => !isPublicIPAddress(address))
  ) {
    throw new AppError(
      "AI_CUSTOM_URL_NOT_ALLOWED",
      "自定义 API 地址解析到了本机、私网、link-local 或云元数据地址，已拒绝请求。",
    );
  }
}

/**
 * Fetch guard for custom APIs.
 *
 * It validates the configured origin, resolves DNS immediately before the
 * request, refuses cross-origin requests and refuses every redirect. The
 * underlying fetch still performs its own DNS lookup, so a hostile DNS
 * server could theoretically rebind between this check and connect. That
 * residual TOCTOU risk is not hidden: fully pinning the validated address
 * would require a custom HTTP transport that preserves TLS SNI/certificate
 * validation and streaming semantics.
 */
export function createCustomAIFetch(
  configuredBaseURL: string,
  dependencies: {
    lookupFunction?: LookupFunction;
    fetchFunction?: FetchFunction;
  } = {},
): FetchFunction {
  const baseURL = new URL(normalizeCustomAIBaseURL(configuredBaseURL));
  const lookupFunction = dependencies.lookupFunction ?? lookup;
  const fetchFunction = dependencies.fetchFunction ?? fetch;

  return async (input, init) => {
    const requestURL = new URL(
      typeof input === "string" || input instanceof URL ? input : input.url,
    );
    if (
      requestURL.protocol !== "https:" ||
      requestURL.origin !== baseURL.origin ||
      requestURL.username ||
      requestURL.password ||
      requestURL.hash
    ) {
      throw new AppError(
        "AI_CUSTOM_URL_NOT_ALLOWED",
        "自定义 API 请求离开了已配置的 HTTPS 公网源站，已拒绝请求。",
      );
    }
    await assertCustomAIHostnameResolvesPublic(
      requestURL.hostname,
      lookupFunction,
    );
    const response = await fetchFunction(input, {
      ...init,
      redirect: "manual",
    });
    if (response.status >= 300 && response.status < 400) {
      throw new AppError(
        "AI_CUSTOM_REDIRECT_FORBIDDEN",
        "自定义 API 返回了重定向，已拒绝跟随；请填写最终 HTTPS Base URL。",
      );
    }
    if (response.url) {
      const finalURL = new URL(response.url);
      if (finalURL.origin !== baseURL.origin || finalURL.protocol !== "https:") {
        throw new AppError(
          "AI_CUSTOM_REDIRECT_FORBIDDEN",
          "自定义 API 请求被重定向到其他源站，已拒绝响应。",
        );
      }
    }
    return response;
  };
}
