"use client";

import { useRef, useState, useTransition } from "react";
import { ArrowUpRight, CalendarClock, Check, Contact, Sparkles } from "lucide-react";

import { createCaptureAction } from "@/app/actions";
import type { CategoryDTO } from "@/features/capture/queries";
import {
  CONTENT_TYPE_LABELS,
  CONTENT_TYPES,
  type ContentType,
} from "@/features/capture/schema";
import { dateTimeLocalToIso } from "@/features/capture/datetime";

function createIdempotencyKey(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }

  if (typeof cryptoApi?.getRandomValues === "function") {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
    return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
  }

  return `capture-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export function QuickCaptureForm({ categories }: { categories: CategoryDTO[] }) {
  const [content, setContent] = useState("");
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  const [contentType, setContentType] = useState<ContentType>("unknown");
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [invalidOccurredAt, setInvalidOccurredAt] = useState(false);
  const occurredAtInput = useRef<HTMLInputElement>(null);
  const pendingRef = useRef(false);
  const idempotency = useRef<{ draft: string; key: string } | null>(null);

  // Button and Ctrl/⌘+Enter share this gate; requestSubmit() can bypass a disabled button.
  const canSubmit = !isPending && content.trim().length > 0;

  function toggleCategory(id: string) {
    setCategoryIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || pendingRef.current) return;

    const occurredAtValue = occurredAtInput.current?.value ?? occurredAt;
    // Invalid datetime-local input is sanitized to "" by browsers; badInput is the
    // signal that distinguishes it from intentionally leaving the field blank.
    const hasBadOccurredAtInput = occurredAtInput.current?.validity.badInput ?? false;
    const occurredAtIso = occurredAtValue ? dateTimeLocalToIso(occurredAtValue) : new Date().toISOString();
    if (hasBadOccurredAtInput || !occurredAtIso) {
      setInvalidOccurredAt(true);
      setDetailsOpen(true);
      setMessage("发生时间无效，请修正后再保存。尚未保存。");
      requestAnimationFrame(() => occurredAtInput.current?.focus());
      return;
    }

    setInvalidOccurredAt(false);
    const draft = JSON.stringify({
      content,
      title,
      subject,
      occurredAt: occurredAtValue,
      contentType,
      categoryIds: [...categoryIds].sort(),
    });
    if (!idempotency.current || idempotency.current.draft !== draft) {
      idempotency.current = { draft, key: createIdempotencyKey() };
    }
    const idempotencyKey = idempotency.current.key;

    pendingRef.current = true;
    setMessage("");
    startTransition(async () => {
      try {
        const result = await createCaptureAction({
          title: title || null,
          subject: subject || null,
          content,
          occurredAt: occurredAtIso,
          contentType,
          categoryIds,
          idempotencyKey,
        });
        if (!result.ok) {
          if (result.error.fieldErrors?.subject || result.error.fieldErrors?.occurredAt) {
            setDetailsOpen(true);
          }
          setInvalidOccurredAt(Boolean(result.error.fieldErrors?.occurredAt));
          setMessage(
            `${result.error.fieldErrors?.subject?.[0] ?? result.error.fieldErrors?.occurredAt?.[0] ?? result.error.fieldErrors?.content?.[0] ?? result.error.message} 尚未保存。`,
          );
          return;
        }
        window.location.replace(`/captures/${result.data.id}`);
      } catch {
        setMessage("保存失败，记录尚未保存，请重试。");
      } finally {
        pendingRef.current = false;
      }
    });
  }

  return (
    <form className="capture-composer" onSubmit={submit}>
      <div className="composer-kicker">
        <Sparkles size={15} /> 快速记录
      </div>
      <textarea
        aria-label="记录正文"
        autoFocus
        maxLength={20_000}
        onChange={(event) => setContent(event.target.value)}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
            event.preventDefault();
            if (canSubmit) event.currentTarget.form?.requestSubmit();
          }
        }}
        placeholder="输入关键词、想法片段、一次经历，或者一个还没想清楚的问题……"
        rows={6}
        value={content}
      />
      <details
        className="capture-optional-fields"
        onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
        open={detailsOpen}
      >
        <summary>补充信息（可选）</summary>
        <input
          aria-label="标题"
          className="composer-title"
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="标题可以稍后再补"
          value={title}
        />
        <div className="capture-context-fields">
          <label>
            <span><Contact size={14} /> 描述对象</span>
            <input
              aria-label="描述对象"
              maxLength={200}
              onChange={(event) => setSubject(event.target.value)}
              placeholder="例如：某公司、某个人、某个项目"
              value={subject}
            />
          </label>
          <label>
            <span><CalendarClock size={14} /> 发生时间</span>
            <input
              aria-label="发生时间"
              aria-describedby={invalidOccurredAt ? "quick-capture-message" : undefined}
              aria-invalid={invalidOccurredAt}
              ref={occurredAtInput}
              onChange={(event) => {
                setOccurredAt(event.target.value);
                setInvalidOccurredAt(false);
                setMessage("");
              }}
              step={60}
              type="datetime-local"
              value={occurredAt}
            />
          </label>
        </div>

        <div className="composer-options">
          <label>
            <span>内容类型</span>
            <select
              aria-label="内容类型"
              onChange={(event) => setContentType(event.target.value as ContentType)}
              value={contentType}
            >
              {CONTENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {CONTENT_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </label>
          {categories.length ? (
            <details className="category-picker">
              <summary>
                分类 {categoryIds.length ? `· ${categoryIds.length}` : ""}
              </summary>
              <div className="category-picker-menu">
                {categories.map((category) => (
                  <button
                    aria-pressed={categoryIds.includes(category.id)}
                    className={categoryIds.includes(category.id) ? "selected" : ""}
                    key={category.id}
                    onClick={() => toggleCategory(category.id)}
                    type="button"
                  >
                    <Check size={14} /> {category.name}
                  </button>
                ))}
              </div>
            </details>
          ) : null}
        </div>
      </details>

      <div className="composer-footer">
        <span aria-live="polite" className={message ? "form-error" : "composer-hint"} id="quick-capture-message">
          {message || `${content.length.toLocaleString()} / 20,000 · Ctrl/⌘ + Enter 保存`}
        </span>
        <button className="button button-primary" disabled={!canSubmit} type="submit">
          {isPending ? "保存中…" : "保存"} <ArrowUpRight size={16} />
        </button>
      </div>
    </form>
  );
}
