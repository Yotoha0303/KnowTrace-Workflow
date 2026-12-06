import type { ContentType } from "@/features/capture/schema";
import type { AISuggestionPayload } from "./schema";

export const NOTE_TEMPLATE_TYPES = ["atomic", "date_log", "moc"] as const;
export type NoteTemplateType = (typeof NOTE_TEMPLATE_TYPES)[number];

export const NOTE_TEMPLATE_LABELS: Record<NoteTemplateType, string> = {
  atomic: "01-原子笔记模板",
  date_log: "02-日期记录与复盘模板",
  moc: "03-专题总览MOC模板",
};

export const SEMANTIC_UNIT_LABELS: Record<AISuggestionPayload["semantic_units"][number]["type"], string> = {
  topic: "主题",
  concept: "概念",
  goal: "目标",
  requirement: "需求",
  constraint: "约束",
  question: "问题",
  scenario: "场景",
  observation: "观察",
  experience: "经历",
  claim: "主张",
  lesson: "经验",
  action: "行动",
  resource: "资料",
  unknown: "未分类",
};

export function inferNoteTemplate(contentType: ContentType): NoteTemplateType {
  return contentType === "experience" || contentType === "observation"
    ? "date_log"
    : "atomic";
}

function canonicalTitle(title: string): string {
  const cleaned = title
    .trim()
    .replace(/\.md$/i, "")
    .replace(/^\d{4}-\d{2}-\d{2}[-_\s]*/, "")
    .replace(/^\d{1,2}[-_\s]+/, "")
    .replace(/[\\/:*?"<>|#\[\]^;；]+/g, "-")
    .replace(/_+/g, "-")
    .replace(/\s+/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48)
    .replace(/-$/g, "");
  return cleaned || "未命名记录";
}

export function canonicalNoteFilename(input: {
  title: string;
  template: NoteTemplateType;
  occurredAt: string;
}): string {
  const title = canonicalTitle(input.title);
  if (input.template === "moc") return `00-${title}.md`;
  if (input.template === "date_log") {
    const date = /^\d{4}-\d{2}-\d{2}/.exec(input.occurredAt)?.[0];
    return date ? `${date}-${title}.md` : `${title}.md`;
  }
  return `${title}.md`;
}

export type StructuredNoteSection = { heading: string; lines: string[] };

export function buildStructuredNotePreview(input: {
  payload: AISuggestionPayload;
  title: string;
  occurredAt: string;
  categoryNames: string[];
}): {
  template: NoteTemplateType;
  templateLabel: string;
  filename: string;
  sections: StructuredNoteSection[];
} {
  const template = input.payload.note_template ?? inferNoteTemplate(input.payload.content_type);
  const semanticLines = input.payload.semantic_units
    .slice(0, 6)
    .map((unit) => `${SEMANTIC_UNIT_LABELS[unit.type]}：${unit.content}`);
  const claimLines = input.payload.claim_candidates.map(
    (claim) => `主张：${claim.statement}；证伪条件：${claim.falsification_criteria}`,
  );
  const questionLines = input.payload.open_questions.slice(0, 3);
  const qualityLines = input.payload.quality_flags.map((flag) => flag.message);
  const actionLines = input.payload.semantic_units
    .filter((unit) => unit.type === "action")
    .map((unit) => unit.content);

  const sections: StructuredNoteSection[] =
    template === "date_log"
      ? [
          { heading: "1. 客观事实（发生了什么 / 做了什么动作）", lines: [input.payload.summary] },
          {
            heading: "2. 真实结果与证据（数字 / 链接 / 原话）",
            lines: [...semanticLines, ...claimLines],
          },
          { heading: "3. 卡点或问题", lines: [...questionLines, ...qualityLines] },
          {
            heading: "4. 下一步 15 分钟物理动作",
            lines: actionLines.length ? actionLines : ["待人工填写"],
          },
        ]
      : template === "moc"
        ? [
            { heading: "一、核心文件（按阅读/使用顺序）", lines: semanticLines },
            {
              heading: "二、子目录说明",
              lines: input.categoryNames.length ? input.categoryNames : ["待人工确认存放边界"],
            },
            { heading: "三、归档与资料区", lines: [...claimLines, ...questionLines] },
          ]
        : [
            { heading: "核心结论（一句话说清）", lines: [input.payload.summary] },
            { heading: "关键内容与依据", lines: [...semanticLines, ...claimLines] },
            {
              heading: "关联双链",
              lines: [
                ...(input.categoryNames.length
                  ? [`所属分类：${input.categoryNames.join("、")}`]
                  : []),
                ...questionLines.map((question) => `待追问：${question}`),
              ],
            },
          ];

  return {
    template,
    templateLabel: NOTE_TEMPLATE_LABELS[template],
    filename: canonicalNoteFilename({ title: input.title, template, occurredAt: input.occurredAt }),
    sections: sections.map((section) => ({
      ...section,
      lines: section.lines.length ? section.lines : ["待人工填写"],
    })),
  };
}
