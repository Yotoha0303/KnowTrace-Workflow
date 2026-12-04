"use client";

import Link from "next/link";
import { Archive, ArrowLeftRight, Bot, ChevronDown, ContactRound, CreditCard, Inbox, Layers, Menu, Scale, Search, Settings2, UserRound } from "lucide-react";
import { usePathname } from "next/navigation";
import { useRef } from "react";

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
  const drawerRef = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  const isActive = (path: string) =>
    path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`);
  const linkProps = (path: string) => ({
    "aria-current": isActive(path) ? ("page" as const) : undefined,
    className: isActive(path) ? "is-active" : undefined,
    onClick: closeDrawer,
  });

  function closeDrawer() {
    if (drawerRef.current) drawerRef.current.open = false;
  }

  return (
    <details className="mobile-nav-drawer" ref={drawerRef}>
      <summary aria-label="打开主要导航" title="菜单">
        <Menu size={21} />
      </summary>
      <div className="mobile-nav-panel">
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
    </details>
  );
}
