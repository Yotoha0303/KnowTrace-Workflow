"use client";

import Link from "next/link";
import { Archive, ArrowLeftRight, Bot, ChevronDown, ContactRound, CreditCard, Inbox, Layers, Menu, Scale, Search, Settings2, UserRound, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { LogoutButton } from "@/components/logout-button";
import { WorkspaceSwitcher } from "@/components/workspace-switcher";
import type { WorkspaceAccess } from "@/features/workspace/service";

type MobileNavDrawerProps = Readonly<{
  currentWorkspaceId: string;
  workspaces: WorkspaceAccess[];
  user: null | { id: number; username: string; nickname: string };
}>;

export function MobileNavDrawer({
  currentWorkspaceId,
  workspaces,
  user,
}: MobileNavDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const summaryRef = useRef<HTMLElement>(null);
  const pathname = usePathname();
  const [lastPathname, setLastPathname] = useState(pathname);

  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    setIsOpen(false);
  }
  const isActive = (path: string) =>
    path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`);
  const linkProps = (path: string) => ({
    "aria-current": isActive(path) ? ("page" as const) : undefined,
    className: isActive(path) ? "is-active" : undefined,
    onClick: closeDrawer,
  });

  function closeDrawer() {
    setIsOpen(false);
  }

  const closeDrawerAndRestoreFocus = useCallback(() => {
    setIsOpen(false);
    summaryRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const root = document.documentElement;
    root.classList.add("mobile-nav-open");

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") closeDrawerAndRestoreFocus();
    }

    document.addEventListener("keydown", closeOnEscape);
    return () => {
      root.classList.remove("mobile-nav-open");
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [closeDrawerAndRestoreFocus, isOpen]);

  return (
    <details
      className="mobile-nav-drawer"
      open={isOpen}
    >
      <summary
        aria-controls="mobile-nav-panel"
        aria-expanded={isOpen}
        aria-label={isOpen ? "关闭主要导航" : "打开主要导航"}
        onClick={(event) => {
          event.preventDefault();
          setIsOpen((value) => !value);
        }}
        ref={summaryRef}
        title={isOpen ? "关闭菜单" : "菜单"}
      >
        {isOpen ? <X aria-hidden="true" size={21} /> : <Menu aria-hidden="true" size={21} />}
      </summary>
      {isOpen ? (
        <button
          aria-label="关闭主要导航"
          className="mobile-nav-scrim"
          onClick={closeDrawerAndRestoreFocus}
          type="button"
        />
      ) : null}
      <div className="mobile-nav-panel" id="mobile-nav-panel">
        <div className="mobile-nav-panel-scroll">
        <WorkspaceSwitcher
          currentWorkspaceId={currentWorkspaceId}
          variant="mobile"
          workspaces={workspaces}
        />

        <p className="mobile-nav-heading">导航</p>
        <nav className="mobile-nav-list" aria-label="移动端主要导航">
          <Link href="/" {...linkProps("/")}>
            <Inbox size={18} /> 收集箱
          </Link>
          <Link href="/archived" {...linkProps("/archived")}>
            <Archive size={18} /> 已归档
          </Link>
          <Link href="/search" {...linkProps("/search")}>
            <Search size={18} /> 知识检索
          </Link>
          <Link href="/subjects" {...linkProps("/subjects")}>
            <ContactRound size={18} /> 对象时间线
          </Link>
          <Link href="/data-transfer" {...linkProps("/data-transfer")}>
            <ArrowLeftRight size={18} /> 数据迁移
          </Link>
          <Link href="/categories" {...linkProps("/categories")}>
            <Settings2 size={18} /> 分类管理
          </Link>
          <Link href="/ai-settings" {...linkProps("/ai-settings")}>
            <Bot size={18} /> AI 配置
          </Link>
          <Link href="/account#billing" onClick={closeDrawer}>
            <CreditCard size={18} /> 订阅
          </Link>
          <details className="advanced-nav advanced-nav-mobile" open={pathname.startsWith("/claims") || undefined}>
            <summary><Layers aria-hidden="true" size={18} /><span>进阶</span><ChevronDown aria-hidden="true" className="advanced-nav-chevron" size={16} /></summary>
            <Link href="/claims" {...linkProps("/claims")}>
              <Scale size={18} /> 可引用结论
            </Link>
          </details>
        </nav>

        {user ? (
          <div className="mobile-nav-account">
            <Link href="/account" onClick={closeDrawer}>
              <UserRound size={18} />
              <span>
                <strong>{user.nickname || user.username}</strong>
                <small>@{user.username} · 账户中心</small>
              </span>
            </Link>
            <LogoutButton />
          </div>
        ) : null}
        </div>
      </div>
    </details>
  );
}
