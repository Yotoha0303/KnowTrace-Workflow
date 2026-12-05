// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MobileNavDrawer } from "./mobile-nav-drawer";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  document.documentElement.classList.remove("mobile-nav-open");
});

describe("mobile navigation drawer", () => {
  it("shows a close state, locks page scroll, and closes from the scrim", () => {
    const { container } = render(
      <MobileNavDrawer currentWorkspaceId="workspace-1" user={null} workspaces={[]} />,
    );
    const drawer = container.querySelector("details.mobile-nav-drawer");
    const summary = screen.getByLabelText("打开主要导航");

    fireEvent.click(summary);

    expect(drawer?.hasAttribute("open")).toBe(true);
    expect(summary.getAttribute("aria-label")).toBe("关闭主要导航");
    expect(summary.getAttribute("aria-expanded")).toBe("true");
    expect(document.documentElement.classList.contains("mobile-nav-open")).toBe(true);

    const scrim = container.querySelector<HTMLButtonElement>(".mobile-nav-scrim");
    expect(scrim).not.toBeNull();
    fireEvent.click(scrim!);

    expect(drawer?.hasAttribute("open")).toBe(false);
    expect(document.documentElement.classList.contains("mobile-nav-open")).toBe(false);
  });

  it("closes after choosing a navigation item", () => {
    const { container } = render(
      <MobileNavDrawer currentWorkspaceId="workspace-1" user={null} workspaces={[]} />,
    );
    const drawer = container.querySelector("details.mobile-nav-drawer");

    fireEvent.click(screen.getByLabelText("打开主要导航"));
    fireEvent.click(screen.getByRole("link", { name: /知识检索/ }));

    expect(drawer?.hasAttribute("open")).toBe(false);
    expect(document.documentElement.classList.contains("mobile-nav-open")).toBe(false);
  });

  it("closes with Escape and restores page scroll", () => {
    const { container } = render(
      <MobileNavDrawer currentWorkspaceId="workspace-1" user={null} workspaces={[]} />,
    );
    const drawer = container.querySelector("details.mobile-nav-drawer");

    fireEvent.click(screen.getByLabelText("打开主要导航"));
    fireEvent.keyDown(document, { key: "Escape" });

    expect(drawer?.hasAttribute("open")).toBe(false);
    expect(document.documentElement.classList.contains("mobile-nav-open")).toBe(false);
  });
});
