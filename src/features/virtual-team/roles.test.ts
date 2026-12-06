import { describe, expect, it } from "vitest";

import {
  buildVirtualTeamPrompt,
  createDerivedLayerMeta,
  evaluateSensitiveAIRoute,
  mapSuggestionStatus,
  mapTopicDecision,
  transitionDerivedLayerStatus,
  validateSourceBacklinks,
} from "./roles";

describe("virtual team roles", () => {
  it("assembles orthogonal role prompts with immutable-source boundaries", () => {
    const prompt = buildVirtualTeamPrompt({
      roleIds: ["recorder", "organizer", "auditor", "retriever"],
      sourceRecordIds: ["capture-1", "capture-2"],
    });
    expect(prompt).toContain("记录员");
    expect(prompt).toContain("整理员");
    expect(prompt).toContain("审计员");
    expect(prompt).toContain("检索员");
    expect(prompt).toContain("原始记录不可变");
    expect(prompt).toContain("capture-1, capture-2");
    expect(prompt).toContain("不得自动合并结论");
  });

  it("creates derived-layer metadata and enforces status transitions", () => {
    const meta = createDerivedLayerMeta({
      roleIds: ["organizer", "auditor"],
      sourceRecordIds: ["capture-1", "capture-1"],
      processor: { kind: "local", label: "本地处理" },
      generatedAt: "2026-12-05T00:00:00.000Z",
      status: "pending",
    });
    expect(meta.sourceRecordIds).toEqual(["capture-1"]);
    expect(transitionDerivedLayerStatus(meta, "accepted").status).toBe("accepted");
    expect(() => transitionDerivedLayerStatus(meta, "pending")).toThrow();
    expect(mapSuggestionStatus("stale")).toBe("superseded");
    expect(mapSuggestionStatus("modified")).toBe("accepted");
    expect(mapTopicDecision("accepted", true)).toBe("superseded");
  });

  it("validates retriever source backlinks", () => {
    expect(
      validateSourceBacklinks({
        referencedSourceIds: ["capture-1"],
        allowedSourceIds: ["capture-1", "capture-2"],
      }),
    ).toEqual({ ok: true, unknownSourceIds: [] });
    expect(
      validateSourceBacklinks({
        referencedSourceIds: ["capture-unknown"],
        allowedSourceIds: ["capture-1"],
      }).ok,
    ).toBe(false);
    expect(
      validateSourceBacklinks({ referencedSourceIds: [], allowedSourceIds: ["capture-1"] }).ok,
    ).toBe(false);
  });

  it("requires explicit per-run risk confirmation for untrusted relays", () => {
    expect(
      evaluateSensitiveAIRoute({
        destinationLabel: "中转服务",
        trust: "untrusted_relay",
        confirmed: false,
      }).allowed,
    ).toBe(false);
    expect(
      evaluateSensitiveAIRoute({
        destinationLabel: "中转服务",
        trust: "untrusted_relay",
        confirmed: true,
      }).allowed,
    ).toBe(true);
    expect(
      evaluateSensitiveAIRoute({
        destinationLabel: "可信服务",
        trust: "trusted",
        confirmed: false,
      }).allowed,
    ).toBe(false);
    expect(
      evaluateSensitiveAIRoute({
        destinationLabel: "可信服务",
        trust: "trusted",
        confirmed: true,
      }).allowed,
    ).toBe(true);
    expect(
      evaluateSensitiveAIRoute({
        destinationLabel: "本地处理",
        trust: "local",
        confirmed: false,
      }).allowed,
    ).toBe(true);
  });

});
