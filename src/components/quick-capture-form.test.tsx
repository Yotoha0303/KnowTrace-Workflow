// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { QuickCaptureForm } from "./quick-capture-form";

const createCaptureAction = vi.fn();

vi.mock("@/app/actions", () => ({
  createCaptureAction: (input: unknown) => createCaptureAction(input),
}));

const category = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "研究",
  description: null,
  status: "active" as const,
  captureCount: 0,
  activeCaptureCount: 0,
  createdById: "00000000-0000-4000-8000-000000000002",
  createdByName: "测试用户",
  canManage: true,
};
const defaultProps = { categories: [category] };
const failure = {
  ok: false,
  error: { code: "VALIDATION_ERROR", message: "测试占位错误" },
};

function fillBody(text = "一条真实的记录") {
  fireEvent.change(screen.getByRole("textbox", { name: "记录正文" }), { target: { value: text } });
}

function saveButton() {
  return screen.getByRole("button", { name: /^保存(?:中…)?$/ });
}

async function save() {
  fireEvent.click(saveButton());
}

describe("quick capture", () => {
  beforeEach(() => {
    createCaptureAction.mockResolvedValue(failure);
  });

  afterEach(() => {
    cleanup();
    createCaptureAction.mockReset();
  });

  it("saves with only body and sends required defaults with a valid current time", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T04:05:06.000Z"));
    render(<QuickCaptureForm {...defaultProps} />);
    expect((screen.getByLabelText("发生时间") as HTMLInputElement).value).toBe("");
    fillBody();

    fireEvent.click(saveButton());

    expect(createCaptureAction).toHaveBeenCalledTimes(1);
    expect(createCaptureAction.mock.calls[0][0]).toMatchObject({
      content: "一条真实的记录",
      occurredAt: "2026-12-05T04:05:06.000Z",
      contentType: "unknown",
      categoryIds: [],
    });
    vi.useRealTimers();
  });

  it("keeps optional fields collapsed until opened and submits their values", async () => {
    render(<QuickCaptureForm {...defaultProps} />);
    const optional = screen.getByText("补充信息（可选）").closest("details");
    expect(optional?.hasAttribute("open")).toBe(false);
    fireEvent.click(screen.getByText("补充信息（可选）"));
    fireEvent.change(screen.getByLabelText("标题"), { target: { value: "标题" } });
    fireEvent.change(screen.getByLabelText("描述对象"), { target: { value: "对象" } });
    fireEvent.change(screen.getByLabelText("发生时间"), { target: { value: "2026-10-01T12:00" } });
    fireEvent.change(screen.getByLabelText("内容类型"), { target: { value: "question" } });
    fireEvent.click(screen.getByText("分类"));
    fireEvent.click(screen.getByRole("button", { name: /研究/ }));
    expect(screen.getByRole("button", { name: /研究/ }).getAttribute("aria-pressed")).toBe("true");
    fillBody();
    await save();

    expect(createCaptureAction.mock.calls[0][0]).toMatchObject({
      title: "标题",
      subject: "对象",
      // datetime.ts intentionally interprets local input in Asia/Shanghai.
      occurredAt: "2026-10-01T04:00:00.000Z",
      contentType: "question",
      categoryIds: [category.id],
    });
  });

  it("allows an empty occurred-at value and submits a valid ISO timestamp", async () => {
    render(<QuickCaptureForm {...defaultProps} />);
    fillBody();
    await save();
    expect(createCaptureAction.mock.calls[0][0].occurredAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(Number.isNaN(Date.parse(createCaptureAction.mock.calls[0][0].occurredAt))).toBe(false);
  });

  it("rejects an invalid occurred-at value and expands the optional fields", async () => {
    render(<QuickCaptureForm {...defaultProps} />);
    fillBody();
    fireEvent.click(screen.getByText("补充信息（可选）"));
    const occurredAt = screen.getByLabelText("发生时间") as HTMLInputElement;
    fireEvent.change(occurredAt, { target: { value: "2026-02-30T12:00" } });
    // Browsers sanitize an invalid datetime-local value to "" and report badInput;
    // jsdom only performs the sanitization, so supply the browser signal explicitly.
    expect(occurredAt.value).toBe("");
    Object.defineProperty(occurredAt, "validity", {
      configurable: true,
      value: { badInput: true },
    });
    fireEvent.click(screen.getByText("补充信息（可选）"));
    expect(screen.getByText("补充信息（可选）").closest("details")?.hasAttribute("open")).toBe(false);
    fireEvent.click(saveButton());

    expect(createCaptureAction).not.toHaveBeenCalled();
    expect(screen.getByText(/发生时间无效.*尚未保存/)).toBeTruthy();
    expect(screen.getByText("补充信息（可选）").closest("details")?.hasAttribute("open")).toBe(true);
    expect(occurredAt.getAttribute("aria-invalid")).toBe("true");
    expect(occurredAt.getAttribute("aria-describedby")).toBe("quick-capture-message");
  });

  it("preserves body and explains that a failed save was not saved", async () => {
    render(<QuickCaptureForm {...defaultProps} />);
    fillBody();
    await save();
    expect((screen.getByRole("textbox", { name: "记录正文" }) as HTMLTextAreaElement).value).toBe("一条真实的记录");
    await waitFor(() => expect(screen.getByText(/尚未保存/)).toBeTruthy());
  });

  it("reuses the idempotency key for an unchanged retry and rotates it after edits", async () => {
    render(<QuickCaptureForm {...defaultProps} />);
    fillBody();
    await save();
    const initialKey = createCaptureAction.mock.calls[0][0].idempotencyKey;
    await waitFor(() => expect(screen.getByText(/尚未保存/)).toBeTruthy());
    await waitFor(() => expect((saveButton() as HTMLButtonElement).disabled).toBe(false));

    fireEvent.click(saveButton());
    await waitFor(() => expect(createCaptureAction).toHaveBeenCalledTimes(2));
    expect(createCaptureAction.mock.calls[1][0].idempotencyKey).toBe(initialKey);
    await waitFor(() => expect((saveButton() as HTMLButtonElement).disabled).toBe(false));

    fireEvent.click(screen.getByText("补充信息（可选）"));
    fireEvent.change(screen.getByLabelText("描述对象"), { target: { value: "新的对象" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(createCaptureAction).toHaveBeenCalledTimes(3));
    expect(createCaptureAction.mock.calls[2][0].idempotencyKey).not.toBe(initialKey);
  });

  it("uses the save label and does not imply immediate organization", () => {
    render(<QuickCaptureForm {...defaultProps} />);
    expect(saveButton().textContent).toContain("保存");
    expect(saveButton().getAttribute("aria-label")).toBeNull();
    expect(screen.queryByText("保存并整理")).toBeNull();
  });

  it("submits with Ctrl+Enter, but not plain Enter or an empty body", () => {
    render(<QuickCaptureForm {...defaultProps} />);
    const textarea = screen.getByRole("textbox", { name: "记录正文" });
    fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
    expect(createCaptureAction).not.toHaveBeenCalled();

    fillBody();
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(createCaptureAction).not.toHaveBeenCalled();
    fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
    expect(createCaptureAction).toHaveBeenCalledTimes(1);
  });

  it("submits with Cmd+Enter and redirects to the saved capture", async () => {
    const replace = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...originalLocation, replace },
    });
    createCaptureAction.mockResolvedValue({ ok: true, data: { id: "capture-123" } });
    try {
      render(<QuickCaptureForm {...defaultProps} />);
      fillBody();
      fireEvent.keyDown(screen.getByRole("textbox", { name: "记录正文" }), {
        key: "Enter",
        metaKey: true,
      });
      await waitFor(() => expect(replace).toHaveBeenCalledWith("/captures/capture-123"));
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: originalLocation,
      });
    }
  });

  it("does not submit twice while the save request is pending", async () => {
    let resolveAction: (value: typeof failure) => void = () => {};
    createCaptureAction.mockImplementation(() => new Promise((resolve) => { resolveAction = resolve; }));
    render(<QuickCaptureForm {...defaultProps} />);
    fillBody();
    const button = saveButton();
    fireEvent.click(button);
    await waitFor(() => expect(saveButton().textContent).toContain("保存中…"));
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole("textbox", { name: "记录正文" }), { key: "Enter", ctrlKey: true });
    expect(createCaptureAction).toHaveBeenCalledTimes(1);
    resolveAction(failure);
  });
});
