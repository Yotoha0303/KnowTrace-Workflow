import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { detectCCSwitch, resolveCCSwitchRoute } from "./connection-check";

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
