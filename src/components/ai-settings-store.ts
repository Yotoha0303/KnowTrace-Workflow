"use client";

import { useMemo, useSyncExternalStore } from "react";

import {
  CUSTOM_AI_PROTOCOLS,
  DEFAULT_CC_SWITCH_BASE_URL,
  type CustomAIProtocol,
} from "@/features/ai-processing/connection";
import type {
  AIConfigurationMode,
  AIDeploymentMode,
} from "@/features/ai-processing/deployment-mode";

export const AI_SETTINGS_SESSION_KEY = "knowtrace.ai-credentials.v1";
const AI_SETTINGS_EVENT = "knowtrace-ai-credentials-changed";

export type AIProvider = "mock" | "openai" | "deepseek" | "custom";
export type AIServiceProvider = "openai" | "deepseek" | "custom";
export type { AIConfigurationMode, AIDeploymentMode, CustomAIProtocol };
export type OpenAIConnectionMode =
  | "api_key"
  | "ccswitch"
  | "ccswitch_auto"
  | "ccswitch_codex_oauth";

export type ExternalAITrust = "trusted" | "untrusted_relay";

export type AISettings = {
  defaultProcessing: "local" | "ai";
  externalTrust: ExternalAITrust;
  provider: AIServiceProvider;
  configurationMode: AIConfigurationMode;
  rememberCredentials: boolean;
  openAIConnectionMode: OpenAIConnectionMode;
  openAIKey: string;
  openAIModel: string;
  ccSwitchCodexModel: string;
  ccSwitchBaseURL: string;
  ccSwitchToken: string;
  deepSeekKey: string;
  deepSeekModel: string;
  customDisplayName: string;
  customProtocol: CustomAIProtocol;
  customBaseURL: string;
  customModel: string;
  customKey: string;
};

export const DEFAULT_AI_SETTINGS: AISettings = {
  defaultProcessing: "local",
  externalTrust: "untrusted_relay",
  provider: "openai",
  configurationMode: "local",
  rememberCredentials: false,
  openAIConnectionMode: "ccswitch_auto",
  openAIKey: "",
  openAIModel: "",
  // 默认别名，非模型选择：CC-Switch Codex OAuth 路由要求 claude- 前缀。
  ccSwitchCodexModel: "claude-sonnet-4-5",
  ccSwitchBaseURL: DEFAULT_CC_SWITCH_BASE_URL,
  ccSwitchToken: "",
  deepSeekKey: "",
  deepSeekModel: "",
  customDisplayName: "BG bot Luna（不可信中转）",
  customProtocol: "anthropic_messages",
  customBaseURL: "https://bansos.gratis/v1",
  customModel: "claude-fable-5.2",
  customKey: "",
};

export function defaultAISettingsForDeployment(
  deploymentMode: AIDeploymentMode,
): AISettings {
  if (deploymentMode === "local") return { ...DEFAULT_AI_SETTINGS };
  return {
    ...DEFAULT_AI_SETTINGS,
    configurationMode: "cloud",
    openAIConnectionMode: "api_key",
  };
}

export function settingsUseCCSwitch(settings: AISettings | null): boolean {
  return Boolean(
    settings &&
      settings.provider === "openai" &&
      settings.openAIConnectionMode !== "api_key",
  );
}

function stringValue(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

export function parseAISettings(raw: string | null): AISettings | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<AISettings> & {
      provider?: string;
    };
    if (!value || typeof value !== "object") return null;
    const hasLegacySecret = Boolean(
      stringValue(value.openAIKey) ||
        stringValue(value.ccSwitchToken) ||
        stringValue(value.deepSeekKey) ||
        stringValue(value.customKey),
    );
    const provider: AIServiceProvider =
      value.provider === "deepseek" || value.provider === "custom"
        ? value.provider
        : "openai";
    const openAIConnectionMode: OpenAIConnectionMode =
      value.openAIConnectionMode === "api_key" ? "api_key" : "ccswitch_auto";
    const inferredConfigurationMode: AIConfigurationMode =
      provider === "openai" && openAIConnectionMode !== "api_key"
        ? "local"
        : "cloud";
    return {
      defaultProcessing: value.defaultProcessing === "ai" ? "ai" : "local",
      externalTrust:
        value.externalTrust === "trusted" ? "trusted" : "untrusted_relay",
      provider,
      configurationMode:
        value.configurationMode === "cloud" || value.configurationMode === "local"
          ? value.configurationMode
          : inferredConfigurationMode,
      rememberCredentials:
        typeof value.rememberCredentials === "boolean"
          ? value.rememberCredentials
          : hasLegacySecret,
      openAIConnectionMode,
      openAIKey: stringValue(value.openAIKey),
      openAIModel: stringValue(value.openAIModel),
      ccSwitchCodexModel: stringValue(
        value.ccSwitchCodexModel,
        DEFAULT_AI_SETTINGS.ccSwitchCodexModel,
      ),
      ccSwitchBaseURL: stringValue(
        value.ccSwitchBaseURL,
        DEFAULT_CC_SWITCH_BASE_URL,
      ),
      ccSwitchToken: stringValue(value.ccSwitchToken),
      deepSeekKey: stringValue(value.deepSeekKey),
      deepSeekModel: stringValue(value.deepSeekModel),
      customDisplayName: stringValue(value.customDisplayName, DEFAULT_AI_SETTINGS.customDisplayName),
      customProtocol: CUSTOM_AI_PROTOCOLS.includes(
        value.customProtocol as CustomAIProtocol,
      )
        ? (value.customProtocol as CustomAIProtocol)
        : DEFAULT_AI_SETTINGS.customProtocol,
      customBaseURL: stringValue(value.customBaseURL, DEFAULT_AI_SETTINGS.customBaseURL),
      customModel: stringValue(value.customModel, DEFAULT_AI_SETTINGS.customModel),
      customKey: stringValue(value.customKey),
    };
  } catch {
    return null;
  }
}

export function aiSettingsForStorage(settings: AISettings): AISettings {
  if (settings.rememberCredentials) return settings;
  return {
    ...settings,
    openAIKey: "",
    ccSwitchToken: "",
    deepSeekKey: "",
    customKey: "",
  };
}

function subscribe(onStoreChange: () => void) {
  window.addEventListener(AI_SETTINGS_EVENT, onStoreChange);
  return () => window.removeEventListener(AI_SETTINGS_EVENT, onStoreChange);
}

function snapshot() {
  try {
    return window.sessionStorage.getItem(AI_SETTINGS_SESSION_KEY);
  } catch {
    return null;
  }
}

function serverSnapshot() {
  return null;
}

export function useSavedAISettings() {
  const raw = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const settings = useMemo(() => parseAISettings(raw), [raw]);
  return { raw, settings };
}

export function saveAISettings(settings: AISettings): boolean {
  try {
    window.sessionStorage.setItem(
      AI_SETTINGS_SESSION_KEY,
      JSON.stringify(aiSettingsForStorage(settings)),
    );
    window.dispatchEvent(new Event(AI_SETTINGS_EVENT));
    return true;
  } catch {
    return false;
  }
}

export function clearAISettings(): boolean {
  try {
    window.sessionStorage.removeItem(AI_SETTINGS_SESSION_KEY);
    window.dispatchEvent(new Event(AI_SETTINGS_EVENT));
    return true;
  } catch {
    return false;
  }
}

export function buildAIConnection(settings: AISettings, provider: AIProvider) {
  if (provider === "openai") {
    const model = settings.openAIModel.trim() || undefined;
    if (settings.openAIConnectionMode === "ccswitch_auto") {
      return {
        mode: "ccswitch_auto" as const,
        baseURL:
          settings.ccSwitchBaseURL.trim() || DEFAULT_CC_SWITCH_BASE_URL,
        apiKey: settings.ccSwitchToken.trim() || undefined,
        model:
          settings.ccSwitchCodexModel.trim() || "claude-sonnet-4-5",
      };
    }
    if (settings.openAIKey.trim()) {
      return {
        mode: "api_key" as const,
        apiKey: settings.openAIKey.trim(),
        model,
      };
    }
    return { mode: "server" as const, model };
  }

  if (provider === "deepseek") {
    const model = settings.deepSeekModel.trim() || undefined;
    if (settings.deepSeekKey.trim()) {
      return {
        mode: "api_key" as const,
        apiKey: settings.deepSeekKey.trim(),
        model,
      };
    }
    return { mode: "server" as const, model };
  }

  if (provider === "custom") {
    return {
      mode: "custom" as const,
      displayName: settings.customDisplayName.trim() || "自定义 API",
      protocol: settings.customProtocol,
      baseURL: settings.customBaseURL.trim(),
      apiKey: settings.customKey.trim(),
      model: settings.customModel.trim(),
    };
  }

  return undefined;
}

export function aiServiceLabel(settings: AISettings | null) {
  if (!settings) return "尚未保存";
  if (settings.provider === "deepseek") return "DeepSeek";
  if (settings.provider === "custom") {
    const displayName = settings.customDisplayName.trim() || "自定义 API";
    let host = "";
    try {
      host = new URL(settings.customBaseURL).host;
    } catch {
      host = "";
    }
    return host
      ? `自定义 API（${displayName} · ${host}）`
      : `自定义 API（${displayName}）`;
  }
  return settings.openAIConnectionMode === "api_key"
    ? "OpenAI API Key"
    : "CC-Switch（跟随当前供应商）";
}

export function aiRouteTrust(settings: AISettings, provider: AIProvider) {
  return provider === "mock" ? ("local" as const) : settings.externalTrust;
}

export function sensitiveRouteInput(settings: AISettings, provider: AIProvider, confirmed: boolean) {
  return {
    trust: aiRouteTrust(settings, provider),
    confirmed,
    destinationLabel: provider === "mock" ? "本地处理" : aiServiceLabel(settings),
  };
}
