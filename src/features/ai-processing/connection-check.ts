import "server-only";

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { generateText } from "ai";
import { z } from "zod";

import {
  ccSwitchHealthURL,
  ccSwitchModelsURL,
  ccSwitchStatusURL,
  firstCCSwitchModelId,
  normalizeCCSwitchBaseURL,
  normalizeCustomAIBaseURL,
  parseCCSwitchProviderStatus,
  supportsCCSwitchDirectMessages,
  type CCSwitchProviderStatus,
} from "./connection";
import type {
  detectCCSwitchSchema,
  testCCSwitchCurrentProviderSchema,
  testCCSwitchCodexOAuthSchema,
  testAIThreeLayerSchema,
  checkCustomAIAddressSchema,
  fetchCustomAIModelsSchema,
} from "./schema";
import { resolveAIDeploymentMode } from "./deployment-mode";
import { parseStructuredAIText } from "./structured-output";
import { AppError } from "@/shared/errors/app-error";
import { createCustomAIFetch } from "@/server/ai/custom-api-fetch";

function assertCCSwitchAllowed() {
  if (resolveAIDeploymentMode(process.env) === "cloud") {
    throw new AppError(
      "AI_CC_SWITCH_CLOUD_FORBIDDEN",
      "CC-Switch 仅供本地部署使用，云端模式已拒绝该请求。请在 AI 配置中改选云端直连预设或自定义 API。",
    );
  }
}

type DetectInput = z.infer<typeof detectCCSwitchSchema>;
type TestInput = z.infer<typeof testCCSwitchCodexOAuthSchema>;
type CurrentProviderTestInput = z.infer<typeof testCCSwitchCurrentProviderSchema>;

export type CCSwitchResolvedRoute = {
  target: CCSwitchProviderStatus | null;
  protocol: "openai_responses" | "anthropic_messages";
  model: string;
};

export async function getCCSwitchActiveTarget(
  input: Pick<DetectInput, "baseURL">,
): Promise<CCSwitchProviderStatus | null> {
  assertCCSwitchAllowed();
  try {
    const response = await fetch(ccSwitchStatusURL(input.baseURL), {
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return null;
    return parseCCSwitchProviderStatus(await response.json());
  } catch {
    return null;
  }
}

async function getCCSwitchCodexModel(baseURL: string): Promise<string | null> {
  try {
    const response = await fetch(ccSwitchModelsURL(baseURL), {
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return null;
    return firstCCSwitchModelId(await response.json());
  } catch {
    return null;
  }
}

function defaultModelForCCSwitchProvider(providerName: string): string | null {
  return /deepseek/i.test(providerName) ? "deepseek-v4-flash" : null;
}

export async function resolveCCSwitchRoute(input: {
  baseURL: string;
  model: string;
}): Promise<CCSwitchResolvedRoute> {
  assertCCSwitchAllowed();
  const target = await getCCSwitchActiveTarget(input);
  const requestedModel = input.model.trim();

  if (target?.appType === "codex") {
    const model =
      !requestedModel || requestedModel.startsWith("claude-")
        ? (await getCCSwitchCodexModel(input.baseURL)) ??
          defaultModelForCCSwitchProvider(target.providerName)
        : requestedModel;
    if (!model) {
      throw new AppError(
        "AI_CC_SWITCH_MODEL_UNRESOLVED",
        `已识别当前供应商为 ${target.providerName}，但 CC-Switch 未提供可用模型目录。请在 KnowTrace-Workflow 高级设置中填写该供应商的模型 ID 后重试。`,
      );
    }
    return { target, protocol: "openai_responses", model };
  }

  if (target && !target.routeActive && supportsCCSwitchDirectMessages(target.providerName)) {
    const deepSeekDefault = defaultModelForCCSwitchProvider(target.providerName);
    return {
      target,
      protocol: "anthropic_messages",
      model:
        deepSeekDefault && (!requestedModel || requestedModel.startsWith("claude-"))
          ? deepSeekDefault
          : requestedModel || "claude-sonnet-4-5",
    };
  }

  if (target && !target.routeActive) {
    throw new AppError(
      "AI_CC_SWITCH_ROUTE_TARGET_INACTIVE",
      `已识别 CC-Switch 当前供应商为 ${target.providerName}，但尚未发现可安全使用的代理协议。请在 CC-Switch“路由”页启用对应应用路由，或在 KnowTrace-Workflow 高级设置中明确配置模型后重试。`,
    );
  }

  return {
    target,
    protocol: "anthropic_messages",
    model: requestedModel || "claude-sonnet-4-5",
  };
}

export async function detectCCSwitch(input: DetectInput) {
  assertCCSwitchAllowed();
  const startedAt = Date.now();
  const healthURL = ccSwitchHealthURL(input.baseURL);
  let response: Response;

  try {
    response = await fetch(healthURL, {
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    const dockerHint = healthURL.includes("host.docker.internal")
      ? " KnowTrace-Workflow 当前通过 Docker 访问宿主机；CC-Switch 默认只监听 127.0.0.1，Docker 无法访问该回环地址。请在 CC-Switch 的“路由”页先停止路由总开关，将监听地址改为 0.0.0.0、端口保持 15721，保存后重新开启路由总开关。"
      : " 请确认 CC-Switch 已启动，并在设置中开启本地代理。";
    throw new AppError(
      "AI_CC_SWITCH_UNREACHABLE",
      `未检测到 CC-Switch。${dockerHint}`,
    );
  }

  if (!response.ok) {
    throw new AppError(
      "AI_CC_SWITCH_UNHEALTHY",
      `CC-Switch 已响应，但健康检查返回 ${response.status}。请重启 CC-Switch 后再试。`,
    );
  }

  const target = await getCCSwitchActiveTarget(input);
  return {
    reachable: true as const,
    latencyMs: Date.now() - startedAt,
    activeProvider: target?.providerName ?? null,
    activeAppType: target?.appType ?? null,
    routeActive: target?.routeActive ?? false,
    directMessagesCompatible:
      Boolean(
        target &&
          !target.routeActive &&
          supportsCCSwitchDirectMessages(target.providerName),
      ),
  };
}

function connectionTestError(error: unknown): AppError {
  const message = error instanceof Error ? error.message : String(error);
  if (/401|403|unauthorized|forbidden|oauth|login|token/i.test(message)) {
    return new AppError(
      "AI_CC_SWITCH_AUTH_INVALID",
      "CC-Switch 已启动，但当前供应商的凭据不可用。请在 CC-Switch 中重新登录或检查 API Key。",
    );
  }
  if (/model.+not supported|模型.+不支持|unsupported.+model/i.test(message)) {
    return new AppError(
      "AI_CC_SWITCH_MODEL_UNSUPPORTED",
      "CC-Switch 已连接，但当前供应商无法识别该模型。请检查 CC-Switch 的模型映射后重试。",
    );
  }
  if (/base_url|base url/i.test(message)) {
    return new AppError(
      "AI_CC_SWITCH_ROUTE_MISCONFIGURED",
      "CC-Switch 当前供应商缺少上游地址。请在 CC-Switch 中检查该供应商的 API 地址和格式。",
    );
  }
  return new AppError(
    "AI_CC_SWITCH_TEST_FAILED",
    "已找到 CC-Switch，但当前供应商未通过结构化输出测试。请检查凭据、模型映射和 API 格式。",
  );
}

const connectionResultSchema = z.object({ ok: z.literal(true) });

export type CCSwitchTestStage = {
  id: "connection" | "route" | "model";
  label: string;
  status: "passed" | "failed" | "skipped";
  message: string;
};

async function runCCSwitchStructuredModelTest(
  input: CurrentProviderTestInput,
  route: CCSwitchResolvedRoute,
) {
  const startedAt = Date.now();
  const baseURL = normalizeCCSwitchBaseURL(input.baseURL);
  const model =
    route.protocol === "openai_responses"
      ? createOpenAI({
          apiKey: input.apiKey || "cc-switch-local",
          baseURL,
        }).responses(route.model)
      : createAnthropic({
          apiKey: input.apiKey || "cc-switch-local",
          baseURL,
        }).messages(route.model);

  const disableDeepSeekThinking =
    route.protocol === "anthropic_messages" &&
    /deepseek/i.test(route.target?.providerName ?? "");
  const result = await generateText({
    model,
    maxOutputTokens: 128,
    timeout: 30_000,
    providerOptions: disableDeepSeekThinking
      ? {
          anthropic: {
            thinking: { type: "disabled" },
          },
        }
      : undefined,
    system: "只返回原始 JSON，不要使用 Markdown 代码块或补充说明。",
    prompt: '返回 {"ok":true}，字段和值必须完全一致。',
  });

  parseStructuredAIText(result.text, connectionResultSchema);

  return {
    connected: true as const,
    providerName: route.target?.providerName ?? null,
    appType: route.target?.appType ?? null,
    protocol: route.protocol,
    requestedModel: input.model,
    routedModel: route.model,
    actualModel: result.response.modelId,
    latencyMs: Date.now() - startedAt,
  };
}

export async function testCCSwitchCurrentProvider(input: CurrentProviderTestInput) {
  assertCCSwitchAllowed();
  await detectCCSwitch(input);
  const route = await resolveCCSwitchRoute(input);
  try {
    return await runCCSwitchStructuredModelTest(input, route);
  } catch (error) {
    throw connectionTestError(error);
  }
}

export async function testCCSwitchThreeLayer(input: CurrentProviderTestInput) {
  assertCCSwitchAllowed();
  const stages: CCSwitchTestStage[] = [];
  const skipped = (id: CCSwitchTestStage["id"], label: string): CCSwitchTestStage => ({
    id,
    label,
    status: "skipped",
    message: "前一层未通过，未执行。",
  });

  let detection: Awaited<ReturnType<typeof detectCCSwitch>>;
  try {
    detection = await detectCCSwitch(input);
    stages.push({
      id: "connection",
      label: "连接检测",
      status: "passed",
      message: `CC-Switch 已响应（${detection.latencyMs}ms）。`,
    });
  } catch (error) {
    stages.push({
      id: "connection",
      label: "连接检测",
      status: "failed",
      message: error instanceof Error ? error.message : "未能连接 CC-Switch。",
    });
    stages.push(skipped("route", "路由识别"), skipped("model", "模型响应"));
    return { passed: false as const, stages, latencyMs: null };
  }

  let route: CCSwitchResolvedRoute;
  try {
    route = await resolveCCSwitchRoute(input);
    const provider = route.target?.providerName ?? "当前供应商";
    stages.push({
      id: "route",
      label: "路由识别",
      status: "passed",
      message: `${provider} · ${route.protocol} · ${route.model}`,
    });
  } catch (error) {
    stages.push({
      id: "route",
      label: "路由识别",
      status: "failed",
      message: error instanceof Error ? error.message : "未能识别当前路由。",
    });
    stages.push(skipped("model", "模型响应"));
    return { passed: false as const, stages, latencyMs: null };
  }

  try {
    const result = await runCCSwitchStructuredModelTest(input, route);
    stages.push({
      id: "model",
      label: "模型响应",
      status: "passed",
      message: `固定结构化响应通过（${result.latencyMs}ms）。`,
    });
    return { passed: true as const, stages, latencyMs: result.latencyMs };
  } catch (error) {
    stages.push({
      id: "model",
      label: "模型响应",
      status: "failed",
      message: connectionTestError(error).message,
    });
    return { passed: false as const, stages, latencyMs: null };
  }
}

export async function testCCSwitchCodexOAuth(input: TestInput) {
  assertCCSwitchAllowed();
  return testCCSwitchCurrentProvider(input);
}


type AIThreeLayerInput = z.infer<typeof testAIThreeLayerSchema>;
type CustomAIAddressInput = z.infer<typeof checkCustomAIAddressSchema>;
type CustomAIModelsInput = z.infer<typeof fetchCustomAIModelsSchema>;
type TestFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
type TestLookup = (
  hostname: string,
  options: { all: true; verbatim: true },
) => Promise<Array<{ address: string; family: number }>>;

function modelIdsFromPayload(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return [];
  const record = payload as Record<string, unknown>;
  const list = Array.isArray(record.data)
    ? record.data
    : Array.isArray(record.models)
      ? record.models
      : [];
  return list.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const value = item as Record<string, unknown>;
    const id = typeof value.id === "string" ? value.id : value.name;
    return typeof id === "string" && id.trim() ? [id.trim()] : [];
  });
}

function customAIHeaders(protocol: CustomAIAddressInput["protocol"], apiKey: string): Record<string, string> {
  if (!apiKey) return {};
  return protocol === "anthropic_messages"
    ? { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }
    : { Authorization: `Bearer ${apiKey}` };
}

export async function checkCustomAIAddress(
  input: CustomAIAddressInput,
  dependencies: { fetchFunction?: TestFetch; lookupFunction?: TestLookup } = {},
) {
  const baseURL = normalizeCustomAIBaseURL(input.baseURL);
  const fetchFunction = createCustomAIFetch(baseURL, dependencies);
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetchFunction(`${baseURL.replace(/\/$/, "")}/models`, {
      headers: customAIHeaders(input.protocol, input.apiKey),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new AppError(
      "AI_CUSTOM_ADDRESS_UNREACHABLE",
      error instanceof AppError ? error.message : "请求地址无法访问，请检查地址和网络。",
    );
  }
  const latencyMs = Date.now() - startedAt;
  const message =
    response.status === 401 || response.status === 403
      ? `请求地址可访问（HTTP ${response.status}，${latencyMs}ms），但鉴权未通过，请检查 API Key。`
      : response.status === 404
        ? `请求地址可访问（HTTP 404，${latencyMs}ms），但未找到模型列表接口。`
        : `请求地址可访问（HTTP ${response.status}，${latencyMs}ms）。`;
  return { reachable: true as const, status: response.status, latencyMs, message };
}

export async function fetchCustomAIModels(
  input: CustomAIModelsInput,
  dependencies: { fetchFunction?: TestFetch; lookupFunction?: TestLookup } = {},
) {
  const baseURL = normalizeCustomAIBaseURL(input.baseURL);
  const fetchFunction = createCustomAIFetch(baseURL, dependencies);
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetchFunction(`${baseURL.replace(/\/$/, "")}/models`, {
      headers: customAIHeaders(input.protocol, input.apiKey),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new AppError(
      "AI_CUSTOM_MODELS_UNREACHABLE",
      error instanceof AppError ? error.message : "无法获取模型列表，请检查请求地址和网络。",
    );
  }
  if (!response.ok) {
    throw new AppError(
      "AI_CUSTOM_MODELS_FAILED",
      response.status === 401 || response.status === 403
        ? `模型列表鉴权失败（HTTP ${response.status}），请检查 API Key。`
        : `模型列表接口不可用（HTTP ${response.status}）。`,
    );
  }
  const models = [...new Set(modelIdsFromPayload(await response.json().catch(() => null)))].slice(0, 500);
  if (models.length === 0) {
    throw new AppError("AI_CUSTOM_MODELS_EMPTY", "模型列表响应中没有可识别的模型 ID。");
  }
  return { models, latencyMs: Date.now() - startedAt };
}

function safeTestFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const status = message.match(/\b(400|401|403|404|408|409|422|429|500|502|503|504)\b/)?.[1];
  if (status === "401" || status === "403") return `鉴权失败（HTTP ${status}），请检查 API Key。`;
  if (status === "404") return "模型或接口不存在（HTTP 404），请检查协议、Base URL 和模型 ID。";
  if (status === "429") return "请求被限流或额度不足（HTTP 429）。";
  if (status) return `服务返回 HTTP ${status}，最小交互未通过。`;
  if (/timeout|timed out|abort/i.test(message)) return "最小交互超时。";
  return "最小交互未通过，请检查协议、Base URL、模型 ID 和 API Key。";
}

/**
 * Three-layer test for cloud presets and custom APIs:
 * 1) Base URL connection, 2) model-list fetch, 3) minimal fixed interaction.
 * A missing/unsupported model-list endpoint is reported at layer 2 but does
 * not hide the decisive layer-3 result.
 */
export async function testAIThreeLayer(
  input: AIThreeLayerInput,
  dependencies: { fetchFunction?: TestFetch; lookupFunction?: TestLookup } = {},
) {
  const config =
    input.provider === "custom"
      ? {
          label: input.displayName,
          protocol: input.protocol,
          baseURL: normalizeCustomAIBaseURL(input.baseURL),
          apiKey: input.apiKey,
          model: input.model,
        }
      : input.provider === "openai"
        ? {
            label: "OpenAI",
            protocol: "openai_responses" as const,
            baseURL: input.apiKey
              ? "https://api.openai.com/v1"
              : process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
            apiKey: input.apiKey || process.env.OPENAI_API_KEY || "",
            model: input.model || process.env.OPENAI_MODEL || "gpt-5.6-luna",
          }
        : {
            label: "DeepSeek",
            protocol: "openai_chat_completions" as const,
            baseURL: process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com",
            apiKey: input.apiKey || process.env.DEEPSEEK_API_KEY || "",
            model: input.model || process.env.DEEPSEEK_MODEL || "deepseek-v4-flash",
          };

  const stages: CCSwitchTestStage[] = [];
  const skipped = (id: CCSwitchTestStage["id"], label: string): CCSwitchTestStage => ({
    id,
    label,
    status: "skipped",
    message: "前一层未通过，未执行。",
  });

  if (!config.apiKey) {
    stages.push(
      { id: "connection", label: "Base URL 连接", status: "failed", message: "未填写 API Key，服务端也未配置。" },
      skipped("route", "模型获取"),
      skipped("model", "模型最小交互"),
    );
    return { passed: false as const, stages, latencyMs: null };
  }

  const fetchFunction: TestFetch =
    input.provider === "custom"
      ? createCustomAIFetch(config.baseURL, dependencies)
      : dependencies.fetchFunction ?? fetch;
  const headers: Record<string, string> =
    config.protocol === "anthropic_messages"
      ? { "x-api-key": config.apiKey, "anthropic-version": "2023-06-01" }
      : { Authorization: `Bearer ${config.apiKey}` };
  const modelsURL = `${config.baseURL.replace(/\/$/, "")}/models`;

  const startedAt = Date.now();
  let modelsResponse: Response;
  try {
    modelsResponse = await fetchFunction(modelsURL, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    stages.push(
      {
        id: "connection",
        label: "Base URL 连接",
        status: "failed",
        message: error instanceof AppError ? error.message : "无法连接 Base URL，请检查地址和网络。",
      },
      skipped("route", "模型获取"),
      skipped("model", "模型最小交互"),
    );
    return { passed: false as const, stages, latencyMs: null };
  }

  stages.push({
    id: "connection",
    label: "Base URL 连接",
    status: "passed",
    message: `${config.label} 已响应（HTTP ${modelsResponse.status}，${Date.now() - startedAt}ms）。`,
  });

  if (!modelsResponse.ok) {
    stages.push({
      id: "route",
      label: "模型获取",
      status: "failed",
      message:
        modelsResponse.status === 401 || modelsResponse.status === 403
          ? `模型列表鉴权失败（HTTP ${modelsResponse.status}）。`
          : `模型列表接口不可用（HTTP ${modelsResponse.status}），继续最小交互。`,
    });
  } else {
    const ids = modelIdsFromPayload(await modelsResponse.json().catch(() => null));
    if (ids.includes(config.model)) {
      stages.push({
        id: "route",
        label: "模型获取",
        status: "passed",
        message: `已获取 ${ids.length} 个模型，包含 ${config.model}。`,
      });
    } else if (ids.length > 0) {
      stages.push({
        id: "route",
        label: "模型获取",
        status: "failed",
        message: `已获取 ${ids.length} 个模型，但未找到 ${config.model}；继续最小交互确认别名。`,
      });
    } else {
      stages.push({
        id: "route",
        label: "模型获取",
        status: "failed",
        message: "模型列表响应中没有可识别的模型 ID；继续最小交互。",
      });
    }
  }

  const modelStartedAt = Date.now();
  try {
    const model =
      config.protocol === "anthropic_messages"
        ? createAnthropic({ apiKey: config.apiKey, baseURL: config.baseURL, fetch: fetchFunction }).messages(config.model)
        : config.protocol === "openai_responses"
          ? createOpenAI({ apiKey: config.apiKey, baseURL: config.baseURL, fetch: fetchFunction }).responses(config.model)
          : createOpenAICompatible({
              name: input.provider === "custom" ? "custom" : "deepseek",
              apiKey: config.apiKey,
              baseURL: config.baseURL,
              supportsStructuredOutputs: false,
              fetch: fetchFunction,
            }).chatModel(config.model);
    const result = await generateText({
      model,
      maxOutputTokens: 128,
      timeout: 30_000,
      system: "只返回原始 JSON，不要使用 Markdown 代码块或补充说明。",
      prompt: '返回 {"ok":true}，字段和值必须完全一致。',
    });
    parseStructuredAIText(result.text, connectionResultSchema);
    const latencyMs = Date.now() - modelStartedAt;
    stages.push({
      id: "model",
      label: "模型最小交互",
      status: "passed",
      message: `固定结构化响应通过（${latencyMs}ms）。`,
    });
    return { passed: true as const, stages, latencyMs };
  } catch (error) {
    stages.push({
      id: "model",
      label: "模型最小交互",
      status: "failed",
      message: safeTestFailure(error),
    });
    return { passed: false as const, stages, latencyMs: null };
  }
}
