import { describe, expect, it } from "vitest";

import {
  DEFAULT_CC_SWITCH_BASE_URL,
  ccSwitchHealthURL,
  ccSwitchModelsURL,
  ccSwitchStatusURL,
  firstCCSwitchModelId,
  isPublicIPAddress,
  normalizeCCSwitchBaseURL,
  normalizeCustomAIBaseURL,
  parseCCSwitchProviderStatus,
  supportsCCSwitchDirectMessages,
} from "./connection";

describe("normalizeCCSwitchBaseURL", () => {
  it("normalizes the Docker host service root to /v1", () => {
    expect(
      normalizeCCSwitchBaseURL("http://host.docker.internal:15721/"),
    ).toBe(DEFAULT_CC_SWITCH_BASE_URL);
  });

  it("allows local loopback addresses", () => {
    expect(normalizeCCSwitchBaseURL("http://127.0.0.1:15721/v1")).toBe(
      "http://127.0.0.1:15721/v1",
    );
  });

  it("builds local CC-Switch service endpoints", () => {
    expect(ccSwitchHealthURL(DEFAULT_CC_SWITCH_BASE_URL)).toBe(
      "http://host.docker.internal:15721/health",
    );
    expect(ccSwitchStatusURL(DEFAULT_CC_SWITCH_BASE_URL)).toBe(
      "http://host.docker.internal:15721/status",
    );
    expect(ccSwitchModelsURL(DEFAULT_CC_SWITCH_BASE_URL)).toBe(
      "http://host.docker.internal:15721/v1/models",
    );
  });

  it("reads the current provider even before an app route target is active", () => {
    expect(
      parseCCSwitchProviderStatus({
        current_provider: "DeepSeek",
        current_provider_id: "provider-deepseek",
        active_targets: [],
      }),
    ).toEqual({
      appType: null,
      providerId: "provider-deepseek",
      providerName: "DeepSeek",
      routeActive: false,
    });
  });

  it("prefers an active Codex route target over the generic current provider", () => {
    expect(
      parseCCSwitchProviderStatus({
        current_provider: "DeepSeek",
        current_provider_id: "provider-deepseek",
        active_targets: [
          {
            app_type: "codex",
            provider_id: "provider-deepseek",
            provider_name: "DeepSeek",
          },
        ],
      }),
    ).toEqual({
      appType: "codex",
      providerId: "provider-deepseek",
      providerName: "DeepSeek",
      routeActive: true,
    });
  });

  it("keeps direct Messages compatibility for Codex and DeepSeek only", () => {
    expect(supportsCCSwitchDirectMessages("Codex")).toBe(true);
    expect(supportsCCSwitchDirectMessages("DeepSeek")).toBe(true);
    expect(supportsCCSwitchDirectMessages("Unknown Provider")).toBe(false);
  });

  it("reads the current CC-Switch Codex catalog model id", () => {
    expect(
      firstCCSwitchModelId({
        models: [{ slug: "deepseek-v4-flash", display_name: "DeepSeek V4 Flash" }],
      }),
    ).toBe("deepseek-v4-flash");
    expect(
      firstCCSwitchModelId({
        models: [{ model: "deepseek-v4-pro", slug: "legacy-slug" }],
      }),
    ).toBe("deepseek-v4-pro");
  });

  it("keeps compatibility with OpenAI-style model lists", () => {
    expect(firstCCSwitchModelId({ data: [{ id: "gpt-5.6-luna" }] })).toBe(
      "gpt-5.6-luna",
    );
    expect(firstCCSwitchModelId({ models: [] })).toBeNull();
  });

  it("rejects remote hosts and unrelated paths", () => {
    expect(() =>
      normalizeCCSwitchBaseURL("https://example.com/v1"),
    ).toThrow();
    expect(() =>
      normalizeCCSwitchBaseURL("http://localhost:15721/admin"),
    ).toThrow();
  });
});


describe("custom API URL safety", () => {
  it("normalizes a public HTTPS base URL", () => {
    expect(normalizeCustomAIBaseURL(" https://API.Example.com/v1/ ")).toBe(
      "https://api.example.com/v1",
    );
    expect(normalizeCustomAIBaseURL("https://8.8.8.8/v1")).toBe(
      "https://8.8.8.8/v1",
    );
  });

  it.each([
    "http://api.example.com/v1",
    "https://localhost/v1",
    "https://api.localhost/v1",
    "https://127.0.0.1/v1",
    "https://10.0.0.1/v1",
    "https://172.16.0.1/v1",
    "https://192.168.1.1/v1",
    "https://169.254.169.254/latest/meta-data",
    "https://[::1]/v1",
    "https://[fe80::1]/v1",
    "https://[fd00::1]/v1",
    "https://metadata.google.internal/v1",
    "https://user:pass@api.example.com/v1",
    "https://api.example.com/v1?token=secret",
    "https://api.example.com/v1#fragment",
    "https://intranet/v1",
  ])("rejects unsafe custom base URL %s", (url) => {
    expect(() => normalizeCustomAIBaseURL(url)).toThrow(/HTTPS 公网/);
  });

  it("classifies public and non-public IP addresses", () => {
    expect(isPublicIPAddress("8.8.8.8")).toBe(true);
    expect(isPublicIPAddress("100.64.0.1")).toBe(false);
    expect(isPublicIPAddress("2606:4700:4700::1111")).toBe(true);
    expect(isPublicIPAddress("::ffff:127.0.0.1")).toBe(false);
    expect(isPublicIPAddress("2001:db8::1")).toBe(false);
  });
});
