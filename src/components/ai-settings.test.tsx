// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AISettingsPanel } from "./ai-settings-panel";
import { detectCCSwitchAction, testAIThreeLayerAction, testCCSwitchThreeLayerAction } from "@/app/actions";

import {
  aiServiceLabel,
  aiSettingsForStorage,
  buildAIConnection,
  DEFAULT_AI_SETTINGS as defaultAISettings,
  parseAISettings,
  saveAISettings,
} from "./ai-settings-store";

vi.mock("@/app/actions", () => ({
  detectCCSwitchAction: vi.fn(async () => ({
    ok: true,
    data: { directMessagesCompatible: true, routeActive: true },
  })),
  testCCSwitchCurrentProviderAction: vi.fn(async () => ({
    ok: false,
    error: { message: "模型测试失败。" },
  })),
  testAIThreeLayerAction: vi.fn(async () => ({
    ok: true,
    data: {
      passed: true,
      latencyMs: 35,
      stages: [
        { id: "connection", label: "Base URL 连接", status: "passed", message: "已响应" },
        { id: "route", label: "模型获取", status: "passed", message: "包含模型" },
        { id: "model", label: "模型最小交互", status: "passed", message: "通过" },
      ],
    },
  })),
  testCCSwitchThreeLayerAction: vi.fn(async () => ({
    ok: true,
    data: {
      passed: true,
      latencyMs: 42,
      stages: [
        { id: "connection", label: "连接检测", status: "passed", message: "已响应" },
        { id: "route", label: "路由识别", status: "passed", message: "当前路由" },
        { id: "model", label: "模型响应", status: "passed", message: "结构化响应通过" },
      ],
    },
  })),
}));

function luminance(hex: string) {
  const channels = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255);
  const linear = channels.map((value) =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground: string, background: string) {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

beforeEach(() => window.sessionStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("unified AI settings store", () => {
  it("migrates legacy credential-only settings without changing the storage key", () => {
    const parsed = parseAISettings(
      JSON.stringify({
        openAIConnectionMode: "ccswitch",
        openAIKey: "fixture-openai-key",
        ccSwitchToken: "fixture-token",
      }),
    );
    expect(parsed?.defaultProcessing).toBe("local");
    expect(parsed?.provider).toBe("openai");
    expect(parsed?.openAIConnectionMode).toBe("ccswitch_auto");
    expect(parsed?.rememberCredentials).toBe(true);
    expect(parsed?.externalTrust).toBe("untrusted_relay");
  });

  it("strips secrets when credential remembering is off", () => {
    const stored = aiSettingsForStorage({
      ...defaultAISettings,
      rememberCredentials: false,
      openAIKey: "fixture-openai-key",
      ccSwitchToken: "fixture-token",
      deepSeekKey: "fixture-deepseek-key",
    });
    expect(stored.openAIKey).toBe("");
    expect(stored.ccSwitchToken).toBe("");
    expect(stored.deepSeekKey).toBe("");
  });

  it("reports save failure instead of claiming success", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage unavailable");
    });
    expect(saveAISettings(defaultAISettings)).toBe(false);
  });
});

describe("unified AI settings panel", () => {
  it("does not echo a saved secret and does not invent an OpenAI test", () => {
    window.sessionStorage.setItem(
      "knowtrace.ai-credentials.v1",
      JSON.stringify({
        ...defaultAISettings,
        provider: "openai",
        configurationMode: "cloud",
        openAIConnectionMode: "api_key",
        rememberCredentials: true,
        openAIKey: "fixture-saved-key",
      }),
    );
    render(<AISettingsPanel />);

    const keyInput = screen.getByLabelText("OpenAI API Key") as HTMLInputElement;
    expect(keyInput.value).toBe("");
    expect(keyInput.placeholder).toContain("已保存");
    expect(screen.getByRole("button", { name: "三层测试" })).toBeTruthy();
    expect(screen.getByText(/Base URL 连接、模型获取、模型最小交互/)).toBeTruthy();
    expect(screen.getByText(/配置只适用于当前标签页/)).toBeTruthy();
  });

  it("gives immediate feedback when choosing the default processing mode", () => {
    render(<AISettingsPanel />);
    fireEvent.click(screen.getByLabelText(/AI 服务/));
    expect(screen.getByText(/已切换为AI 服务.*保存配置.*生效/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/AI 服务/));
    expect(screen.getByText("当前已选择AI 服务。")).toBeTruthy();
  });

  it("runs the three-layer test for a custom API", async () => {
    render(<AISettingsPanel deploymentMode="cloud" />);
    fireEvent.click(screen.getByText("自定义 API").closest("label")!);
    fireEvent.change(screen.getByLabelText("自定义 API Key"), { target: { value: "fixture-key" } });
    fireEvent.click(screen.getByRole("button", { name: "三层测试" }));
    await waitFor(() => expect(testAIThreeLayerAction).toHaveBeenCalled());
    expect(await screen.findByText("三层测试通过")).toBeTruthy();
    expect(screen.getByText(/2\. 模型获取/)).toBeTruthy();
  });

  it("keeps the draft and reports an explicit save failure", () => {
    render(<AISettingsPanel />);
    fireEvent.click(screen.getByLabelText(/AI 服务/));
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage unavailable");
    });
    fireEvent.click(screen.getByRole("button", { name: "保存配置" }));
    expect(screen.getByText(/保存失败：浏览器拒绝写入当前标签页存储/)).toBeTruthy();
    expect(screen.getByText("有未保存更改。")).toBeTruthy();
  });
});

describe("sidebar theme tokens", () => {
  it("keeps readable text on neutral surfaces and removes the pale-green override", () => {
    const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).not.toContain("#edf4e9");
    expect(css).toContain("--sidebar: #f1f2ec");
    expect(css).toContain("--focus: #934014");
    expect(contrast("#192a23", "#f1f2ec")).toBeGreaterThanOrEqual(7);
    expect(contrast("#4e5d55", "#f1f2ec")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#16392d", "#dfeadd")).toBeGreaterThanOrEqual(7);
    expect(contrast("#fffefa", "#16392d")).toBeGreaterThanOrEqual(7);
    expect(contrast("#5f6d64", "#f8f8f2")).toBeGreaterThanOrEqual(4.5);
  });
});


describe("custom API and deployment modes", () => {
  it("migrates old settings and builds a custom connection", () => {
    const legacy = parseAISettings(
      JSON.stringify({ provider: "deepseek", deepSeekModel: "fixture" }),
    );
    expect(legacy?.configurationMode).toBe("cloud");
    expect(legacy?.customDisplayName).toBe("BG bot Luna");
    expect(legacy?.customProtocol).toBe("anthropic_messages");
    expect(legacy?.customBaseURL).toBe("https://bansos.gratis/v1");
    expect(legacy?.customModel).toBe("claude-fable-5.2");
    expect(legacy?.customKey).toBe("");

    const custom = {
      ...defaultAISettings,
      provider: "custom" as const,
      configurationMode: "cloud" as const,
      customDisplayName: "Example API",
      customProtocol: "anthropic_messages" as const,
      customBaseURL: "https://api.example.com/v1",
      customModel: "example-model",
      customKey: "fixture-custom-key",
    };
    expect(buildAIConnection(custom, "custom")).toEqual({
      mode: "custom",
      displayName: "Example API",
      protocol: "anthropic_messages",
      baseURL: "https://api.example.com/v1",
      apiKey: "fixture-custom-key",
      model: "example-model",
    });
    expect(aiServiceLabel(custom)).toContain("api.example.com");
    expect(
      aiSettingsForStorage({ ...custom, rememberCredentials: false }).customKey,
    ).toBe("");
  });

  it("locks cloud deployments to cloud mode, hides CC-Switch, and prompts migration", async () => {
    vi.mocked(detectCCSwitchAction).mockClear();
    window.sessionStorage.setItem(
      "knowtrace.ai-credentials.v1",
      JSON.stringify({
        ...defaultAISettings,
        provider: "openai",
        configurationMode: "local",
        openAIConnectionMode: "ccswitch_auto",
      }),
    );
    render(<AISettingsPanel deploymentMode="cloud" />);

    expect(screen.getByText(/云端部署 · 云端模式（锁定）/)).toBeTruthy();
    expect(screen.queryByLabelText(/CC-Switch（跟随当前供应商）/)).toBeNull();
    expect(screen.queryByLabelText(/本地模式/)).toBeNull();
    expect(screen.getByText(/旧配置选择了 CC-Switch/)).toBeTruthy();
    expect(detectCCSwitchAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText(/填写显示名称/));
    expect(screen.getByLabelText("自定义 API 显示名称")).toBeTruthy();
    expect(screen.getByLabelText("自定义 API 协议")).toBeTruthy();
    expect(screen.getByLabelText("自定义 API Base URL")).toBeTruthy();
    expect(screen.getByLabelText("自定义 API 模型")).toBeTruthy();
    expect(screen.getByLabelText("自定义 API Key")).toBeTruthy();
    expect(screen.getAllByText(/API 提供者为第三方，请妥善使用/).length).toBeGreaterThan(0);
  });

  it("keeps CC-Switch detection and three-layer test visible for inconsistent local settings", async () => {
    vi.mocked(detectCCSwitchAction).mockClear();
    window.sessionStorage.setItem(
      "knowtrace.ai-credentials.v1",
      JSON.stringify({
        ...defaultAISettings,
        provider: "custom",
        configurationMode: "local",
        openAIConnectionMode: "api_key",
      }),
    );
    render(<AISettingsPanel deploymentMode="local" />);

    const ccSwitch = screen.getByLabelText(/CC-Switch（跟随当前供应商）/) as HTMLInputElement;
    expect(ccSwitch.checked).toBe(true);
    expect(screen.getByRole("button", { name: "三层测试" })).toBeTruthy();
    await waitFor(() => expect(detectCCSwitchAction).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: "三层测试" }));
    await waitFor(() => expect(testCCSwitchThreeLayerAction).toHaveBeenCalled());
    expect(await screen.findByText(/1\. 连接检测/)).toBeTruthy();
    expect(screen.getByText(/2\. 路由识别/)).toBeTruthy();
    expect(screen.getByText(/3\. 模型响应/)).toBeTruthy();
  });

  it("allows local deployments to switch between local and cloud views", () => {
    render(<AISettingsPanel deploymentMode="local" />);
    expect(screen.getByLabelText(/CC-Switch（跟随当前供应商）/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/只显示云端直连预设/));
    expect(screen.queryByLabelText(/CC-Switch（跟随当前供应商）/)).toBeNull();
    expect(screen.getByLabelText(/填写显示名称/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/显示并使用本机 CC-Switch/));
    expect(screen.getByLabelText(/CC-Switch（跟随当前供应商）/)).toBeTruthy();
  });
});
