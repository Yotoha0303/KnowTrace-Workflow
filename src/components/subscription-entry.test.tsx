// @vitest-environment jsdom

import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BillingSection } from "./billing-section";
import { MobileNavDrawer } from "./mobile-nav-drawer";
import { SidebarNav } from "./sidebar-nav";

vi.mock("next/navigation", () => ({
  usePathname: () => "/ai-settings",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

afterEach(cleanup);

describe("subscription entry", () => {
  it("links the desktop sidebar to the billing anchor", () => {
    render(<SidebarNav />);

    expect(screen.getByRole("link", { name: "订阅" }).getAttribute("href")).toBe("/account#billing");
    const aiSettings = screen.getByRole("link", { name: "AI 配置" });
    expect(aiSettings.getAttribute("href")).toBe("/ai-settings");
    expect(aiSettings.getAttribute("aria-current")).toBe("page");
    expect(aiSettings.className).toContain("is-active");
  });

  it("links the mobile drawer to the billing anchor", () => {
    render(
      <MobileNavDrawer
        currentWorkspaceId="workspace-1"
        user={null}
        workspaces={[]}
      />,
    );

    expect(screen.getByRole("link", { name: "订阅", hidden: true }).getAttribute("href")).toBe("/account#billing");
    const aiSettings = screen.getByRole("link", { name: "AI 配置", hidden: true });
    expect(aiSettings.getAttribute("href")).toBe("/ai-settings");
    expect(aiSettings.getAttribute("aria-current")).toBe("page");
  });

  it("renders the billing anchor and keeps disabled billing explicit", () => {
    const { container } = render(
      <BillingSection
        currentPeriodEnd={null}
        disabledReason="订阅功能尚未启用。"
        enabled={false}
        scheduledAction={null}
        scheduledEffectiveAt={null}
        status={null}
      />,
    );

    expect(container.querySelector("#billing")).not.toBeNull();
    expect(screen.getByRole("status").textContent).toContain("未启用");
    expect(screen.queryByRole("button", { name: "开始月订阅" })).toBeNull();
  });
});
