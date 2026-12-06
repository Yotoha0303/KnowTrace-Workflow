import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { checkCustomAIAddress, detectCCSwitch, fetchCustomAIModels, resolveCCSwitchRoute, testAIThreeLayer } from "./connection-check";

const originalMode = process.env.KNOWTRACE_DEPLOYMENT_MODE;

afterEach(() => {
  if (originalMode === undefined) delete process.env.KNOWTRACE_DEPLOYMENT_MODE;
  else process.env.KNOWTRACE_DEPLOYMENT_MODE = originalMode;
  vi.unstubAllGlobals();
});

describe("CC-Switch deployment boundary", () => {
  it("rejects detection and route resolution in cloud mode before fetch", async () => {
    process.env.KNOWTRACE_DEPLOYMENT_MODE = "cloud";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      detectCCSwitch({ baseURL: "http://127.0.0.1:15721/v1" }),
    ).rejects.toThrow(/云端模式已拒绝/);
    await expect(
      resolveCCSwitchRoute({
        baseURL: "http://127.0.0.1:15721/v1",
        model: "claude-sonnet-4-5",
      }),
    ).rejects.toThrow(/云端模式已拒绝/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});


describe("cloud/custom three-layer test", () => {
  it("checks base URL, model list, and minimal Anthropic interaction", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/models")) {
        return Response.json({ data: [{ id: "fixture-model" }] });
      }
      return Response.json({
        id: "msg_fixture",
        type: "message",
        role: "assistant",
        model: "fixture-model",
        content: [{ type: "text", text: '{"ok":true}' }],
        stop_reason: "end_turn",
        usage: { input_tokens: 1, output_tokens: 1 },
      });
    });
    const result = await testAIThreeLayer(
      {
        provider: "custom",
        displayName: "Fixture",
        protocol: "anthropic_messages",
        baseURL: "https://api.example.com/v1",
        apiKey: "fixture-key",
        model: "fixture-model",
      },
      {
        fetchFunction: fetchMock,
        lookupFunction: async () => [{ address: "93.184.216.34", family: 4 }],
      },
    );
    expect(result.passed).toBe(true);
    expect(result.stages.map((stage) => stage.label)).toEqual([
      "Base URL 连接",
      "模型获取",
      "模型最小交互",
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});


describe("custom API split checks", () => {
  it("checks address accessibility separately without model interaction", async () => {
    const fetchMock = vi.fn(async (...args: [RequestInfo | URL]) => { void args; return new Response(null, { status: 401 }); });
    const result = await checkCustomAIAddress(
      { protocol: "anthropic_messages", baseURL: "https://api.example.com/v1", apiKey: "fixture-key" },
      { fetchFunction: fetchMock, lookupFunction: async () => [{ address: "93.184.216.34", family: 4 }] },
    );
    expect(result.reachable).toBe(true);
    expect(result.status).toBe(401);
    expect(result.message).toContain("请求地址可访问");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0]).endsWith("/models")).toBe(true);
  });

  it("fetches selectable models separately", async () => {
    const fetchMock = vi.fn(async () => Response.json({ data: [{ id: "model-a" }, { id: "model-b" }, { id: "model-a" }] }));
    const result = await fetchCustomAIModels(
      { protocol: "anthropic_messages", baseURL: "https://api.example.com/v1", apiKey: "fixture-key" },
      { fetchFunction: fetchMock, lookupFunction: async () => [{ address: "93.184.216.34", family: 4 }] },
    );
    expect(result.models).toEqual(["model-a", "model-b"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
