import { describe, expect, it } from "vitest";

import {
  buildSearchPattern,
  dateInKnowTraceTimeZone,
  hasAdvancedSearchFilters,
  makeSearchSnippet,
  normalizeDateFilter,
  normalizeSearchQuery,
  normalizeSubjectFilter,
  occurredAtBounds,
} from "./utils";

describe("search utilities", () => {
  it("formats the default search day in the KnowTrace-Workflow time zone", () => {
    expect(dateInKnowTraceTimeZone(new Date("2026-08-21T15:59:59.999Z"))).toBe("2026-08-21");
    expect(dateInKnowTraceTimeZone(new Date("2026-08-21T16:00:00.000Z"))).toBe("2026-08-22");
  });

  it("normalizes whitespace and bounds user queries", () => {
    expect(normalizeSearchQuery("  AI\n  知识库  ")).toBe("AI 知识库");
    expect(normalizeSearchQuery("x".repeat(120))).toHaveLength(100);
  });

  it("keeps advanced filters optional and detects active constraints", () => {
    expect(hasAdvancedSearchFilters({ type: "all", subject: "", from: "", to: "" })).toBe(false);
    expect(hasAdvancedSearchFilters({ type: "claim", subject: "", from: "", to: "" })).toBe(true);
    expect(hasAdvancedSearchFilters({ type: "all", categoryId: "category-1", subject: "", from: "", to: "" })).toBe(true);
    expect(hasAdvancedSearchFilters({ type: "all", subject: "", from: "2026-08-01", to: "" })).toBe(true);
  });

  it("normalizes subject and date filters", () => {
    expect(normalizeSubjectFilter("  某公司\n 华东团队 ")).toBe("某公司 华东团队");
    expect(normalizeDateFilter("2026-08-22")).toBe("2026-08-22");
    expect(normalizeDateFilter("2026-02-31")).toBe("");
  });

  it("creates inclusive Shanghai calendar-day bounds", () => {
    const { start, endExclusive } = occurredAtBounds("2026-08-01", "2026-08-22");
    expect(start?.toISOString()).toBe("2026-07-31T16:00:00.000Z");
    expect(endExclusive?.toISOString()).toBe("2026-08-22T16:00:00.000Z");
  });

  it("treats SQL wildcard characters as literal input", () => {
    expect(buildSearchPattern("100%_ready\\now")).toBe(
      "%100\\%\\_ready\\\\now%",
    );
  });

  it("keeps the matching Chinese phrase in a bounded snippet", () => {
    const snippet = makeSearchSnippet(
      [`前置内容${"甲".repeat(120)}输入不确定性，输出结构化和系统化的内容${"乙".repeat(120)}`],
      "输入不确定性",
      80,
    );

    expect(snippet).toContain("输入不确定性");
    expect(snippet.startsWith("…")).toBe(true);
    expect(snippet.endsWith("…")).toBe(true);
    expect(snippet.length).toBeLessThanOrEqual(82);
  });
});
