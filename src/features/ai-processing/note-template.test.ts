import { describe, expect, it } from "vitest";

import {
  buildStructuredNotePreview,
  canonicalNoteFilename,
  inferNoteTemplate,
} from "./note-template";
import type { AISuggestionPayload } from "./schema";

const payload: AISuggestionPayload = {
  suggested_title: "AI 整理提速",
  summary: "用紧凑结构减少模型输出。",
  content_type: "experience",
  note_template: "date_log",
  existing_category_candidates: [],
  new_category_candidates: [],
  content_suggestions: [],
  claim_candidates: [],
  semantic_units: [
    {
      type: "action",
      content: "复测整理耗时",
      source_excerpt: "复测整理耗时",
      confidence: 0.9,
    },
  ],
  open_questions: ["是否低于 20 秒？"],
  quality_flags: [],
};

describe("note template", () => {
  it("uses the three Obsidian naming tracks", () => {
    expect(inferNoteTemplate("observation")).toBe("date_log");
    expect(inferNoteTemplate("thought_fragment")).toBe("atomic");
    expect(
      canonicalNoteFilename({
        title: "2026-12-06 AI 整理/提速.md",
        template: "date_log",
        occurredAt: "2026-12-06T09:00:00.000Z",
      }),
    ).toBe("2026-12-06-AI整理-提速.md");
    expect(
      canonicalNoteFilename({
        title: "01_幂等性 设计",
        template: "atomic",
        occurredAt: "2026-12-06T09:00:00.000Z",
      }),
    ).toBe("幂等性设计.md");
    expect(
      canonicalNoteFilename({
        title: "知识管理",
        template: "moc",
        occurredAt: "2026-12-06T09:00:00.000Z",
      }),
    ).toBe("00-知识管理.md");
  });

  it("builds date-log sections from the existing payload", () => {
    const preview = buildStructuredNotePreview({
      payload,
      title: payload.suggested_title,
      occurredAt: "2026-12-06T09:00:00.000Z",
      categoryNames: ["AI 与知识管理"],
    });
    expect(preview.templateLabel).toBe("02-日期记录与复盘模板");
    expect(preview.filename).toBe("2026-12-06-AI整理提速.md");
    expect(preview.sections.map((section) => section.heading)).toEqual([
      "1. 客观事实（发生了什么 / 做了什么动作）",
      "2. 真实结果与证据（数字 / 链接 / 原话）",
      "3. 卡点或问题",
      "4. 下一步 15 分钟物理动作",
    ]);
    expect(preview.sections[3].lines).toEqual(["复测整理耗时"]);
  });
});
