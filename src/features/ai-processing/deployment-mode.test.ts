import { describe, expect, it } from "vitest";

import {
  effectiveAIConfigurationMode,
  isCCSwitchConnectionMode,
  resolveAIDeploymentMode,
} from "./deployment-mode";

describe("AI deployment mode", () => {
  it("defaults Vercel to cloud and other runtimes to local", () => {
    expect(resolveAIDeploymentMode({ VERCEL: "1" })).toBe("cloud");
    expect(resolveAIDeploymentMode({ VERCEL_ENV: "production" })).toBe("cloud");
    expect(resolveAIDeploymentMode({})).toBe("local");
  });

  it("lets an explicit deployment mode win and fails closed on invalid values", () => {
    expect(
      resolveAIDeploymentMode({
        KNOWTRACE_DEPLOYMENT_MODE: "local",
        VERCEL: "1",
      }),
    ).toBe("local");
    expect(
      resolveAIDeploymentMode({ KNOWTRACE_DEPLOYMENT_MODE: "cloud" }),
    ).toBe("cloud");
    expect(
      resolveAIDeploymentMode({ KNOWTRACE_DEPLOYMENT_MODE: "surprise" }),
    ).toBe("cloud");
  });

  it("locks cloud deployments to cloud configuration", () => {
    expect(effectiveAIConfigurationMode("cloud", "local")).toBe("cloud");
    expect(effectiveAIConfigurationMode("local", "local")).toBe("local");
    expect(effectiveAIConfigurationMode("local", "cloud")).toBe("cloud");
  });

  it("recognizes every CC-Switch connection mode", () => {
    expect(isCCSwitchConnectionMode("ccswitch")).toBe(true);
    expect(isCCSwitchConnectionMode("ccswitch_auto")).toBe(true);
    expect(isCCSwitchConnectionMode("ccswitch_codex_oauth")).toBe(true);
    expect(isCCSwitchConnectionMode("custom")).toBe(false);
  });
});
