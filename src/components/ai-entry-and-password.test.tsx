// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  detectCCSwitchAction,
  generateTopicSynthesisAction,
  organizeCaptureAction,
} from "@/app/actions";
import type { CaptureDetailDTO } from "@/features/capture/queries";
import type { TopicSynthesisDTO } from "@/features/topic-synthesis/queries";

import CapturePage from "@/app/captures/[id]/page";
import { getCaptureDetail, listCategories } from "@/features/capture/queries";
import { findSimilarCaptures } from "@/features/similarity/queries";

import { AIReviewPanel } from "./ai-review-panel";
import { PasswordInput } from "./password-input";
import { TopicSynthesisPanel } from "./topic-synthesis-panel";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/components/capture-workspace", () => ({
  CaptureWorkspace: () => <section>原始记录优先</section>,
}));
vi.mock("@/components/claim-workflow-panel", () => ({
  ClaimWorkflowPanel: () => <section>主张与证据</section>,
}));
vi.mock("@/components/similar-capture-panel", () => ({
  SimilarCapturePanel: () => <section>相似记录</section>,
}));
vi.mock("@/features/capture/queries", () => ({
  getCaptureDetail: vi.fn(),
  listCategories: vi.fn(),
}));
vi.mock("@/features/similarity/queries", () => ({
  findSimilarCaptures: vi.fn(),
}));

vi.mock("@/app/actions", () => ({
  auditClaimAction: vi.fn(),
  decideSuggestionAction: vi.fn(),
  decideTopicSynthesisAction: vi.fn(),
  detectCCSwitchAction: vi.fn(),
  generateTopicSynthesisAction: vi.fn(),
  organizeCaptureAction: vi.fn(),
  rollbackSuggestionAction: vi.fn(),
  testCCSwitchCurrentProviderAction: vi.fn(),
  testCCSwitchThreeLayerAction: vi.fn(),
}));

const capture = {
  id: "capture-1",
  title: "原始记录",
  content: "原始内容",
  contentType: "note",
  version: 3,
  claims: [],
  revisions: [],
  aiHistory: [],
} as unknown as CaptureDetailDTO;

function expectUnifiedAISettingsLink(container: HTMLElement) {
  expect(container.querySelector("details.ai-advanced-settings")).toBeNull();
  expect(container.querySelector('input[type="password"]')).toBeNull();
  expect(screen.queryByLabelText(/OpenAI API Key|DeepSeek API Key|代理地址|模型路由名/)).toBeNull();
  expect(screen.getByRole("link", { name: "AI 配置" }).getAttribute("href")).toBe("/ai-settings");
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.sessionStorage.setItem(
    "knowtrace.ai-credentials.v1",
    JSON.stringify({
      defaultProcessing: "local",
      externalTrust: "trusted",
      provider: "openai",
      openAIConnectionMode: "ccswitch_auto",
      rememberCredentials: false,
    }),
  );
  vi.clearAllMocks();
  vi.mocked(detectCCSwitchAction).mockResolvedValue({
    ok: true,
    data: { directMessagesCompatible: true, routeActive: true },
  } as never);
  vi.mocked(organizeCaptureAction).mockResolvedValue({
    ok: false,
    error: { message: "服务未配置。" },
  } as never);
  vi.mocked(generateTopicSynthesisAction).mockResolvedValue({
    ok: false,
    error: { message: "服务未配置。" },
  } as never);
});

afterEach(cleanup);

describe("ordinary AI entry points", () => {
  it("keeps record provider and key settings out of the daily flow and triggers local then AI actions", async () => {
    const { container } = render(
      <AIReviewPanel
        capture={capture}
        categories={[]}
        editorReady
        hasUnsavedChanges={false}
      />,
    );

    expect(screen.getByRole("heading", { name: "整理这条记录" })).toBeTruthy();
    expect(screen.getByLabelText("处理方式")).toBeTruthy();
    expect(screen.getByText(/数据去向：本地处理/)).toBeTruthy();
    expectUnifiedAISettingsLink(container);

    fireEvent.click(screen.getByRole("button", { name: /整理这条记录/ }));
    await waitFor(() => expect(organizeCaptureAction).toHaveBeenCalled());
    expect(vi.mocked(organizeCaptureAction).mock.calls[0]?.[0]).toMatchObject({
      provider: "mock",
    });
    expect(await screen.findByText(/原始记录已保留.*本地处理不产生外部模型费用/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("处理方式"), { target: { value: "ai" } });
    expect(screen.getByText(/会发送到已配置的 AI 服务/)).toBeTruthy();
    expect(screen.getByText(/费用\/额度：由该服务决定，当前无法确认/)).toBeTruthy();
    expect(screen.getByLabelText("虚拟团队处理流程")).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/我确认本次将内容发送到/));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /整理这条记录/ })).not.toHaveProperty(
        "disabled",
        true,
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: /整理这条记录/ }));
    await waitFor(() => expect(organizeCaptureAction).toHaveBeenCalledTimes(2));
    expect(vi.mocked(organizeCaptureAction).mock.calls[1]?.[0]).toMatchObject({
      provider: "openai",
    });
    expect(
      await screen.findByText(/无法确认外部 AI 服务是否已收费或消耗额度.*可能再次产生费用或消耗额度/),
    ).toBeTruthy();
  });

  it("keeps topic provider settings out of the daily flow, labels failures generically, and triggers local then AI generation", async () => {
    const failed = {
      id: "synthesis-1",
      provider: "deepseek",
      model: "hidden-model",
      status: "failed",
      decision: "pending",
      payload: null,
      isStale: false,
      sourceCaptureCount: 1,
      sourceClaimCount: 0,
      sourceTruncated: false,
      captureRefs: [],
      claimRefs: [],
      latencyMs: null,
      errorCode: "provider_unconfigured",
      createdAt: "2026-12-05T00:00:00.000Z",
      completedAt: null,
    } as TopicSynthesisDTO;
    const { container } = render(
      <TopicSynthesisPanel categoryId="topic-1" currentCaptureCount={1} history={[failed]} />,
    );

    expect(screen.getByLabelText("处理方式")).toBeTruthy();
    expect(screen.getByText(/原始记录与已有成功档案仍被保留/)).toBeTruthy();
    expect(screen.getByText(/无法确认外部 AI 服务是否已收费或消耗额度/)).toBeTruthy();
    expect(container.textContent).not.toContain("hidden-model");
    expectUnifiedAISettingsLink(container);

    fireEvent.click(screen.getByRole("button", { name: "生成主题综合档案" }));
    await waitFor(() => expect(generateTopicSynthesisAction).toHaveBeenCalled());
    expect(vi.mocked(generateTopicSynthesisAction).mock.calls[0]?.[0]).toMatchObject({
      provider: "mock",
    });

    fireEvent.change(screen.getByLabelText("处理方式"), { target: { value: "ai" } });
    expect(screen.getByText(/记录、主张与人工结论快照会发送到已配置的 AI 服务/)).toBeTruthy();
    expect(screen.getByLabelText("虚拟团队处理流程")).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/我确认本次将内容发送到/));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "生成主题综合档案" })).not.toHaveProperty(
        "disabled",
        true,
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "生成主题综合档案" }));
    await waitFor(() => expect(generateTopicSynthesisAction).toHaveBeenCalledTimes(2));
    expect(vi.mocked(generateTopicSynthesisAction).mock.calls[1]?.[0]).toMatchObject({
      provider: "openai",
    });
  });
});

describe("sensitive route gate", () => {
  it("blocks external AI by default when the route is untrusted", () => {
    window.sessionStorage.clear();
    render(
      <AIReviewPanel
        capture={capture}
        categories={[]}
        editorReady
        hasUnsavedChanges={false}
      />,
    );
    fireEvent.change(screen.getByLabelText("处理方式"), { target: { value: "ai" } });
    expect(screen.getByText(/API 提供者为第三方，请妥善使用/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /正在确认 AI 服务可用性|整理这条记录/ })).toHaveProperty(
      "disabled",
      true,
    );
    expect(organizeCaptureAction).not.toHaveBeenCalled();
  });
});

describe("capture detail progressive disclosure", () => {
  it("leads with the next step and keeps related, evidence, and history sections closed", async () => {
    vi.mocked(getCaptureDetail).mockResolvedValue({
      ...capture,
      subject: null,
      updatedAt: "2026-12-05T00:00:00.000Z",
      canManage: true,
      revisions: [
        {
          id: "revision-1",
          version: 2,
          title: "旧标题",
          subject: null,
          content: "旧内容",
          occurredAt: "2026-12-04T00:00:00.000Z",
          contentType: "note",
          createdAt: "2026-12-04T00:00:00.000Z",
        },
      ],
    } as never);
    vi.mocked(listCategories).mockResolvedValue([]);
    vi.mocked(findSimilarCaptures).mockResolvedValue([]);

    const { container } = render(
      await CapturePage({ params: Promise.resolve({ id: "capture-1" }) }),
    );

    expect(screen.getByText(/下一步：/)).toBeTruthy();
    expect(screen.getByText("原始记录优先")).toBeTruthy();
    const sections = container.querySelectorAll("details.detail-progressive-section");
    expect(sections).toHaveLength(3);
    sections.forEach((section) => expect(section.hasAttribute("open")).toBe(false));
    expect(container.querySelector("#claims")?.tagName).toBe("DETAILS");
    expect(screen.getByText(/形成可引用结论时再用：判断与证据/)).toBeTruthy();
  });
});

describe("password visibility", () => {
  it("defaults to hidden and toggles without submitting", () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <label>
          密码
          <PasswordInput autoComplete="current-password" label="密码" name="password" required />
        </label>
      </form>,
    );

    const input = screen.getByLabelText("密码") as HTMLInputElement;
    const toggle = screen.getByRole("button", { name: "显示密码" });
    expect(input.type).toBe("password");
    expect(toggle.getAttribute("type")).toBe("button");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(toggle);
    expect(input.type).toBe("text");
    expect(screen.getByRole("button", { name: "隐藏密码" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
