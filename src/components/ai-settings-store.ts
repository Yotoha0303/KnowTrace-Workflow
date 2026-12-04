"use client";

import { useMemo, useSyncExternalStore } from "react";

import { DEFAULT_CC_SWITCH_BASE_URL } from "@/features/ai-processing/connection";

export const AI_SETTINGS_SESSION_KEY = "knowtrace.ai-credentials.v1";
const AI_SETTINGS_EVENT = "knowtrace-ai-credentials-changed";

export type AIProvider = "mock" | "openai" | "deepseek";
export type AIServiceProvider = "openai" | "deepseek";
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
  rememberCredentials: boolean;
  openAIConnectionMode: OpenAIConnectionMode;
  openAIKey: string;
  openAIModel: string;
  ccSwitchCodexModel: string;
  ccSwitchBaseURL: string;
  ccSwitchToken: string;
  deepSeekKey: string;
  deepSeekModel: string;
};

export const DEFAULT_AI_SETTINGS: AISettings = {
  defaultProcessing: "local",
  externalTrust: "untrusted_relay",
  provider: "openai",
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
};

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
        stringValue(value.deepSeekKey),
    );
    return {
      defaultProcessing: value.defaultProcessing === "ai" ? "ai" : "local",
      externalTrust:
        value.externalTrust === "trusted" ? "trusted" : "untrusted_relay",
      provider: value.provider === "deepseek" ? "deepseek" : "openai",
      rememberCredentials:
        typeof value.rememberCredentials === "boolean"
          ? value.rememberCredentials
          : hasLegacySecret,
      openAIConnectionMode:
        value.openAIConnectionMode === "api_key"
          ? "api_key"
          : "ccswitch_auto",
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

  return undefined;
}

export function aiServiceLabel(settings: AISettings | null) {
  if (!settings) return "尚未保存";
  if (settings.provider === "deepseek") return "DeepSeek";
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
