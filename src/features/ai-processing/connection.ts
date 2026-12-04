import { AppError } from "@/shared/errors/app-error";

const LOCAL_CC_SWITCH_HOSTS = new Set([
  "127.0.0.1",
  "[::1]",
  "localhost",
  "host.docker.internal",
]);

export const DEFAULT_CC_SWITCH_BASE_URL =
  "http://host.docker.internal:15721/v1";

export function normalizeCCSwitchBaseURL(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new AppError(
      "AI_CC_SWITCH_URL_INVALID",
      "CC-Switch 地址格式无效。",
    );
  }

  if (
    !["http:", "https:"].includes(url.protocol) ||
    !LOCAL_CC_SWITCH_HOSTS.has(url.hostname.toLowerCase()) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new AppError(
      "AI_CC_SWITCH_URL_NOT_ALLOWED",
      "CC-Switch 仅允许使用本机 HTTP(S) 地址，且不能包含账号、查询参数或锚点。",
    );
  }

  const path = url.pathname.replace(/\/+$/, "");
  if (path && path !== "/v1") {
    throw new AppError(
      "AI_CC_SWITCH_PATH_INVALID",
      "CC-Switch 地址应填写服务根地址或 /v1 地址。",
    );
  }

  url.pathname = "/v1";
  return url.toString().replace(/\/$/, "");
}

export function ccSwitchHealthURL(value: string): string {
  const url = new URL(normalizeCCSwitchBaseURL(value));
  url.pathname = "/health";
  return url.toString();
}

export function ccSwitchStatusURL(value: string): string {
  const url = new URL(normalizeCCSwitchBaseURL(value));
  url.pathname = "/status";
  return url.toString();
}

export function ccSwitchModelsURL(value: string): string {
  const url = new URL(normalizeCCSwitchBaseURL(value));
  url.pathname = "/v1/models";
  return url.toString();
}

export type CCSwitchProviderStatus = {
  appType: "codex" | "claude" | null;
  providerId: string;
  providerName: string;
  routeActive: boolean;
};

export function supportsCCSwitchDirectMessages(providerName: string): boolean {
  return /deepseek|codex/i.test(providerName.trim());
}

export function parseCCSwitchProviderStatus(
  value: unknown,
): CCSwitchProviderStatus | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const activeTargets = Array.isArray(record.active_targets)
    ? record.active_targets
    : [];

  for (const preferredType of ["codex", "claude"] as const) {
    const target = activeTargets.find((item) => {
      if (!item || typeof item !== "object") return false;
      return (item as Record<string, unknown>).app_type === preferredType;
    });
    if (!target || typeof target !== "object") continue;
    const targetRecord = target as Record<string, unknown>;
    const providerName =
      typeof targetRecord.provider_name === "string"
        ? targetRecord.provider_name.trim()
        : "";
    if (!providerName) continue;
    return {
      appType: preferredType,
      providerId:
        typeof targetRecord.provider_id === "string"
          ? targetRecord.provider_id.trim()
          : "",
      providerName,
      routeActive: true,
    };
  }

  const providerName =
    typeof record.current_provider === "string"
      ? record.current_provider.trim()
      : "";
  if (!providerName) return null;
  return {
    appType: null,
    providerId:
      typeof record.current_provider_id === "string"
        ? record.current_provider_id.trim()
        : "",
    providerName,
    routeActive: false,
  };
}

export function firstCCSwitchModelId(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;

  const models = Array.isArray(record.models) ? record.models : [];
  for (const item of models) {
    if (!item || typeof item !== "object") continue;
    const model = item as Record<string, unknown>;
    if (typeof model.model === "string" && model.model.trim()) {
      return model.model.trim();
    }
    if (typeof model.slug === "string" && model.slug.trim()) {
      return model.slug.trim();
    }
  }

  const data = Array.isArray(record.data) ? record.data : [];
  for (const item of data) {
    if (!item || typeof item !== "object") continue;
    const model = item as Record<string, unknown>;
    if (typeof model.id === "string" && model.id.trim()) {
      return model.id.trim();
    }
  }

  return null;
}

export const CUSTOM_AI_PROTOCOLS = [
  "openai_chat_completions",
  "anthropic_messages",
  "openai_responses",
] as const;
export type CustomAIProtocol = (typeof CUSTOM_AI_PROTOCOLS)[number];

function parseIPv4(value: string): number[] | null {
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  const octets = parts.map((part) => {
    if (!/^(0|[1-9]\d*)$/.test(part)) return Number.NaN;
    return Number(part);
  });
  return octets.every((octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255)
    ? octets
    : null;
}

function isPublicIPv4(octets: number[]): boolean {
  const [a, b, c] = octets;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 192 && b === 88 && c === 99) return false;
  if (a === 192 && b === 168) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  if (a >= 224) return false;
  return true;
}

function expandIPv6(value: string): number[] | null {
  let address = value.toLowerCase().replace(/^\[|\]$/g, "");
  const zoneIndex = address.indexOf("%");
  if (zoneIndex >= 0) return null;

  const lastColon = address.lastIndexOf(":");
  if (lastColon >= 0 && address.includes(".")) {
    const ipv4 = parseIPv4(address.slice(lastColon + 1));
    if (!ipv4) return null;
    const high = ((ipv4[0] << 8) | ipv4[1]).toString(16);
    const low = ((ipv4[2] << 8) | ipv4[3]).toString(16);
    address = `${address.slice(0, lastColon)}:${high}:${low}`;
  }

  const halves = address.split("::");
  if (halves.length > 2) return null;
  const parseHalf = (half: string) =>
    half === ""
      ? []
      : half.split(":").map((part) => {
          if (!/^[0-9a-f]{1,4}$/.test(part)) return Number.NaN;
          return Number.parseInt(part, 16);
        });
  const left = parseHalf(halves[0]);
  const right = halves.length === 2 ? parseHalf(halves[1]) : [];
  if ([...left, ...right].some((part) => !Number.isInteger(part))) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...Array(missing).fill(0), ...right];
}

function isPublicIPv6(groups: number[]): boolean {
  const [a, b, c, d, e, f, g, h] = groups;
  if (groups.every((group) => group === 0)) return false;
  if (groups.slice(0, 7).every((group) => group === 0) && h === 1) return false;
  // IPv4-mapped and IPv4-translated forms must obey the IPv4 policy.
  if (
    a === 0 && b === 0 && c === 0 && d === 0 && e === 0 &&
    (f === 0xffff || f === 0)
  ) {
    return isPublicIPv4([g >> 8, g & 0xff, h >> 8, h & 0xff]);
  }
  if ((a & 0xfe00) === 0xfc00) return false; // unique local fc00::/7
  if ((a & 0xffc0) === 0xfe80) return false; // link local fe80::/10
  if ((a & 0xff00) === 0xff00) return false; // multicast
  if (a === 0x2001 && b === 0x0db8) return false; // documentation
  if (a === 0x2001 && b === 0x0002) return false; // benchmarking / ORCHID-adjacent special use
  if (a === 0x2001 && (b & 0xfff0) === 0x0010) return false; // ORCHID
  if (a === 0x0064 && b === 0xff9b) return false; // NAT64 translation prefixes
  if (a === 0x2002) return false; // 6to4 can embed non-public IPv4 targets
  if ((a & 0xe000) !== 0x2000) return false; // currently allocated global unicast is 2000::/3
  return true;
}

export function isPublicIPAddress(value: string): boolean {
  const ipv4 = parseIPv4(value);
  if (ipv4) return isPublicIPv4(ipv4);
  const ipv6 = expandIPv6(value);
  return ipv6 ? isPublicIPv6(ipv6) : false;
}

function isIPLiteral(hostname: string): boolean {
  return parseIPv4(hostname) !== null || expandIPv6(hostname) !== null;
}

/**
 * Synchronous SSRF boundary for user-supplied custom API endpoints.
 * The server additionally resolves DNS and rejects redirects immediately
 * before each request; see src/server/ai/custom-api-fetch.ts.
 */
export function normalizeCustomAIBaseURL(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new AppError(
      "AI_CUSTOM_URL_INVALID",
      "自定义 API Base URL 格式无效。",
    );
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  const forbiddenHostname =
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname === "metadata.google.internal" ||
    hostname === "instance-data" ||
    (!isIPLiteral(hostname) && !hostname.includes("."));
  const forbiddenIP = isIPLiteral(hostname) && !isPublicIPAddress(hostname);
  const unsafePath =
    /%(?:2f|5c|00)/i.test(url.pathname) ||
    url.pathname.includes("\\") ||
    url.pathname.split("/").some((segment) => segment === "." || segment === "..");

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    forbiddenHostname ||
    forbiddenIP ||
    unsafePath
  ) {
    throw new AppError(
      "AI_CUSTOM_URL_NOT_ALLOWED",
      "自定义 API 仅允许 HTTPS 公网地址，且不能包含账号、查询参数、锚点或本机/私网/元数据地址。",
    );
  }

  url.hostname = hostname;
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  return url.toString().replace(/\/$/, "");
}
