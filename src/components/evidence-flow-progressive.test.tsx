// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ClaimsPage from "@/app/claims/page";
import { listClaims } from "@/features/capture/queries";
import type { ReliabilityDossierDTO } from "@/features/reliability/queries";

import { MobileNavDrawer } from "./mobile-nav-drawer";
import { ReliabilityPanel } from "./reliability-panel";
import { SidebarNav } from "./sidebar-nav";

const submitIndependentReviewAction = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/features/capture/queries", () => ({
  listClaims: vi.fn(),
}));

vi.mock("@/app/actions", () => ({
  assessSourceAuthorityAction: vi.fn(),
  publishReliableKnowledgeAction: vi.fn(),
  submitIndependentReviewAction: (input: unknown) => submitIndependentReviewAction(input),
}));

const readiness = [
  ["authenticated", true],
  ["concluded", true],
  ["evidence_count", true],
  ["evidence_current", true],
  ["authority", true],
  ["strong_authority", true],
  ["independent_sources", true],
  ["independent_review", false],
].map(([code, passed]) => ({ code: String(code), label: String(code), passed: Boolean(passed) }));

const dossier = {
  claim: {
    id: "claim-1",
    captureId: "capture-1",
    captureTitle: "原始记录",
    statement: "这是一个需要核对材料的判断",
    falsificationCriteria: "出现相反材料时应修正",
    status: "concluded",
  },
  review: {
    id: "review-1",
    reviewNumber: 1,
    assessment: "inconclusive",
    rationale: "现有材料仍不足以形成确定判断。",
    limitations: "缺少第二位研究者复核。",
    reviewerId: "author-1",
    reviewerName: "作者",
    createdAt: "2026-12-05T00:00:00.000Z",
  },
  evidence: [],
  independentReviews: [],
  releases: [],
  readiness,
  readyToPublish: false,
} as unknown as ReliabilityDossierDTO;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listClaims).mockResolvedValue([]);
  submitIndependentReviewAction.mockResolvedValue({
    ok: false,
    error: { message: "服务暂时不可用。" },
  });
});

afterEach(cleanup);

describe("evidence flow progressive disclosure", () => {
  it("keeps the advanced entry closed in desktop and mobile navigation", () => {
    const { container, unmount } = render(<SidebarNav />);
    const desktopAdvanced = container.querySelector("details.advanced-nav");
    expect(desktopAdvanced?.hasAttribute("open")).toBe(false);
    expect(screen.getByRole("link", { name: "可引用结论", hidden: true }).getAttribute("href")).toBe("/claims");
    expect(screen.queryByText("主张库")).toBeNull();
    unmount();

    const mobile = render(
      <MobileNavDrawer currentWorkspaceId="workspace-1" user={null} workspaces={[]} />,
    );
    const mobileAdvanced = mobile.container.querySelector("details.advanced-nav-mobile");
    expect(mobileAdvanced?.hasAttribute("open")).toBe(false);
    expect(screen.getByRole("link", { name: /可引用结论/, hidden: true }).getAttribute("href")).toBe("/claims");
  });

  it("presents claims as an optional conclusion flow with a non-blocking empty state", async () => {
    render(await ClaimsPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("heading", { name: "可引用结论" })).toBeTruthy();
    expect(screen.getByText(/普通记录、整理和搜索不需要进入这里/)).toBeTruthy();
    expect(screen.getByText(/普通记录不受影响/)).toBeTruthy();
    expect(screen.queryByText("主张库")).toBeNull();
    expect(screen.queryByText(/可靠发布/)).toBeNull();
  });

  it("opens only the next reliability step and keeps unreviewed state explicit", async () => {
    const { container } = render(
      <ReliabilityPanel
        actor={{ authenticated: true, id: "reviewer-1", name: "复核者" } as never}
        dossier={dossier}
      />,
    );

    expect(screen.getByText("当前状态：未完成独立复核")).toBeTruthy();
    expect(screen.getByText(/可以随时暂停/)).toBeTruthy();
    expect(screen.getByLabelText("内容层级").textContent).toContain("原始记录");
    expect(screen.getByLabelText("内容层级").textContent).toContain("可引用版本");

    const steps = container.querySelectorAll("details.reliability-step");
    expect(steps).toHaveLength(3);
    expect(steps[0]?.hasAttribute("open")).toBe(false);
    expect(steps[1]?.hasAttribute("open")).toBe(true);
    expect(steps[2]?.hasAttribute("open")).toBe(false);

    fireEvent.change(screen.getByLabelText(/复核依据/), {
      target: { value: "已检查材料边界、反例和适用范围。" },
    });
    fireEvent.click(screen.getByRole("button", { name: /保存独立复核/ }));
    await waitFor(() => expect(submitIndependentReviewAction).toHaveBeenCalled());
    expect(await screen.findByText(/复核未保存：服务暂时不可用。 当前状态未改变/)).toBeTruthy();
  });
});
