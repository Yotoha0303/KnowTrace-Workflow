import { describe, expect, it } from "vitest";

import {
  auditClaimSchema,
  claimAIAuditPayloadSchema,
  aiSuggestionPayloadSchema,
  organizeCaptureSchema,
  rollbackSuggestionSchema,
  testCCSwitchCurrentProviderSchema,
  testCCSwitchCodexOAuthSchema,
} from "./schema";

describe("claimAIAuditPayloadSchema", () => {
  it("accepts a bounded evidence audit instead of a truth verdict", () => {
    const result = claimAIAuditPayloadSchema.safeParse({
      summary: "现有证据覆盖有限，需要交叉核对。",
      evidence_coverage: "limited",
      evidence_balance: "one_sided",
      findings: [
        {
          category: "coverage_gap",
          severity: "medium",
          message: "只有一个来源。",
          evidence_ids: ["d92f5b20-52d0-4b3e-b9ad-3b1fd759bd6a"],
        },
      ],
      missing_checks: ["补充独立来源。"],
      recommended_assessment: "needs_more_evidence",
      boundary_notice: "这不是事实裁决。",
    });

    expect(result.success).toBe(true);
  });

  it("applies the same provider boundary to claim audits", () => {
    const result = auditClaimSchema.safeParse({
      claimId: "d92f5b20-52d0-4b3e-b9ad-3b1fd759bd6a",
      provider: "deepseek",
      connection: {
        mode: "ccswitch_codex_oauth",
        baseURL: "http://host.docker.internal:15721/v1",
      },
    });

    expect(result.success).toBe(false);
  });
});

describe("aiSuggestionPayloadSchema", () => {
  it("accepts a traceable structured suggestion", () => {
    const result = aiSuggestionPayloadSchema.safeParse({
      suggested_title: "AI 知识库",
      summary: "整理散碎知识输入。",
      content_type: "thought_fragment",
      existing_category_candidates: [],
      new_category_candidates: [
        { name: "知识管理", reason: "原文主题", confidence: 0.8 },
      ],
      semantic_units: [
        {
          type: "goal",
          content: "整理散碎知识输入",
          source_excerpt: "整理散碎知识输入",
          confidence: 0.9,
        },
      ],
      open_questions: ["如何确认可靠性？"],
      quality_flags: [],
    });

    expect(result.success).toBe(true);
  });

  it("rejects out-of-range confidence", () => {
    const result = aiSuggestionPayloadSchema.safeParse({
      suggested_title: "标题",
      summary: "摘要",
      content_type: "unknown",
      existing_category_candidates: [],
      new_category_candidates: [],
      semantic_units: [
        {
          type: "claim",
          content: "内容",
          source_excerpt: "内容",
          confidence: 1.2,
        },
      ],
      open_questions: [],
      quality_flags: [],
    });

    expect(result.success).toBe(false);
  });

  it("accepts UI-provided API credentials without persisting them in the suggestion schema", () => {
    const result = organizeCaptureSchema.safeParse({
      captureId: "d92f5b20-52d0-4b3e-b9ad-3b1fd759bd6a",
      expectedCaptureVersion: 1,
      provider: "deepseek",
      sensitiveDataRoute: {
        trust: "trusted",
        confirmed: true,
        destinationLabel: "fixture trusted service",
      },
      connection: {
        mode: "api_key",
        apiKey: "sk-test-only-credential",
        model: "deepseek-v4-flash",
      },
    });

    expect(result.success).toBe(true);
  });

  it("only allows CC-Switch for the OpenAI provider", () => {
    const result = organizeCaptureSchema.safeParse({
      captureId: "d92f5b20-52d0-4b3e-b9ad-3b1fd759bd6a",
      expectedCaptureVersion: 1,
      provider: "deepseek",
      connection: {
        mode: "ccswitch",
        baseURL: "http://host.docker.internal:15721/v1",
      },
    });

    expect(result.success).toBe(false);
  });

  it("accepts the CC-Switch Claude to Codex OAuth route", () => {
    const result = organizeCaptureSchema.safeParse({
      captureId: "d92f5b20-52d0-4b3e-b9ad-3b1fd759bd6a",
      expectedCaptureVersion: 1,
      provider: "openai",
      sensitiveDataRoute: {
        trust: "trusted",
        confirmed: true,
        destinationLabel: "fixture trusted service",
      },
      connection: {
        mode: "ccswitch_codex_oauth",
        baseURL: "http://host.docker.internal:15721/v1",
        model: "claude-sonnet-4-5",
      },
    });

    expect(result.success).toBe(true);
  });

  it("accepts a provider-neutral CC-Switch route for DeepSeek switching", () => {
    const result = organizeCaptureSchema.safeParse({
      captureId: "d92f5b20-52d0-4b3e-b9ad-3b1fd759bd6a",
      expectedCaptureVersion: 1,
      provider: "openai",
      sensitiveDataRoute: {
        trust: "trusted",
        confirmed: true,
        destinationLabel: "fixture trusted service",
      },
      connection: {
        mode: "ccswitch_auto",
        baseURL: "http://host.docker.internal:15721/v1",
        model: "deepseek-v4-pro",
      },
    });

    expect(result.success).toBe(true);
  });

  it("rejects a GPT model ID on the Claude to Codex OAuth route", () => {
    const result = organizeCaptureSchema.safeParse({
      captureId: "d92f5b20-52d0-4b3e-b9ad-3b1fd759bd6a",
      expectedCaptureVersion: 1,
      provider: "openai",
      connection: {
        mode: "ccswitch_codex_oauth",
        baseURL: "http://host.docker.internal:15721/v1",
        model: "gpt-5.6-sol",
      },
    });

    expect(result.success).toBe(false);
  });

  it("validates the lightweight CC-Switch connection test", () => {
    expect(
      testCCSwitchCurrentProviderSchema.safeParse({
        baseURL: "http://host.docker.internal:15721/v1",
        model: "deepseek-v4-pro",
      }).success,
    ).toBe(true);
    expect(
      testCCSwitchCodexOAuthSchema.safeParse({
        baseURL: "http://host.docker.internal:15721/v1",
        model: "claude-sonnet-4-5",
      }).success,
    ).toBe(true);
    expect(
      testCCSwitchCodexOAuthSchema.safeParse({
        baseURL: "http://host.docker.internal:15721/v1",
        model: "gpt-5.6-sol",
      }).success,
    ).toBe(false);
  });

  it("requires explicit risk confirmation for untrusted relays and external routes", () => {
    const base = {
      captureId: "d92f5b20-52d0-4b3e-b9ad-3b1fd759bd6a",
      expectedCaptureVersion: 1,
      provider: "openai" as const,
    };
    expect(organizeCaptureSchema.safeParse(base).success).toBe(false);
    expect(
      organizeCaptureSchema.safeParse({
        ...base,
        sensitiveDataRoute: {
          trust: "untrusted_relay",
          confirmed: false,
          destinationLabel: "relay",
        },
      }).success,
    ).toBe(false);
    expect(
      organizeCaptureSchema.safeParse({
        ...base,
        sensitiveDataRoute: {
          trust: "trusted",
          confirmed: false,
          destinationLabel: "trusted service",
        },
      }).success,
    ).toBe(false);
    expect(
      organizeCaptureSchema.safeParse({
        ...base,
        provider: "mock",
      }).success,
    ).toBe(true);
  });

  it("requires an optimistic capture version for a full AI rollback", () => {
    expect(
      rollbackSuggestionSchema.safeParse({
        suggestionId: "d92f5b20-52d0-4b3e-b9ad-3b1fd759bd6a",
        expectedCaptureVersion: 3,
      }).success,
    ).toBe(true);
    expect(
      rollbackSuggestionSchema.safeParse({
        suggestionId: "d92f5b20-52d0-4b3e-b9ad-3b1fd759bd6a",
        expectedCaptureVersion: 0,
      }).success,
    ).toBe(false);
  });
});

describe("custom API provider schema", () => {
  const connection = {
    mode: "custom" as const,
    displayName: "Example API",
    protocol: "openai_chat_completions" as const,
    baseURL: "https://api.example.com/v1/",
    apiKey: "fixture-key",
    model: "example-model",
  };
  const base = {
    captureId: "d92f5b20-52d0-4b3e-b9ad-3b1fd759bd6a",
    expectedCaptureVersion: 1,
    provider: "custom" as const,
    connection,
  };

  it("accepts a confirmed trusted custom route and normalizes the base URL", () => {
    const result = organizeCaptureSchema.safeParse({
      ...base,
      sensitiveDataRoute: {
        trust: "trusted",
        confirmed: true,
        destinationLabel: "自定义 API（Example API · api.example.com）",
      },
    });
    expect(result.success).toBe(true);
    if (result.success && result.data.connection?.mode === "custom") {
      expect(result.data.connection.baseURL).toBe("https://api.example.com/v1");
    }
  });

  it("allows custom routes only after explicit per-run risk confirmation", () => {
    expect(
      organizeCaptureSchema.safeParse({
        ...base,
        sensitiveDataRoute: {
          trust: "untrusted_relay",
          confirmed: true,
          destinationLabel: "自定义 API（Example API · api.example.com）",
        },
      }).success,
    ).toBe(true);
    expect(
      organizeCaptureSchema.safeParse({
        ...base,
        sensitiveDataRoute: {
          trust: "trusted",
          confirmed: false,
          destinationLabel: "自定义 API（Example API · api.example.com）",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects private custom URLs and provider/connection mismatches", () => {
    expect(
      organizeCaptureSchema.safeParse({
        ...base,
        connection: { ...connection, baseURL: "https://127.0.0.1/v1" },
        sensitiveDataRoute: {
          trust: "trusted",
          confirmed: true,
          destinationLabel: "local",
        },
      }).success,
    ).toBe(false);
    expect(
      organizeCaptureSchema.safeParse({
        ...base,
        provider: "openai",
        sensitiveDataRoute: {
          trust: "trusted",
          confirmed: true,
          destinationLabel: "mismatch",
        },
      }).success,
    ).toBe(false);
  });
});
