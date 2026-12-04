"use client";

import Link from "next/link";
import { Archive, ArrowLeftRight, ContactRound, CreditCard, Inbox, Menu, Scale, Search, Settings2, UserRound } from "lucide-react";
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
          <Link href="/" onClick={closeDrawer}>
            <Inbox size={18} /> 收集箱
          </Link>
          <Link href="/archived" onClick={closeDrawer}>
            <Archive size={18} /> 已归档
          </Link>
          <Link href="/search" onClick={closeDrawer}>
            <Search size={18} /> 知识检索
          </Link>
          <Link href="/subjects" onClick={closeDrawer}>
            <ContactRound size={18} /> 对象时间线
          </Link>
          <Link href="/data-transfer" onClick={closeDrawer}>
            <ArrowLeftRight size={18} /> 数据迁移
          </Link>
          <Link href="/categories" onClick={closeDrawer}>
            <Settings2 size={18} /> 分类管理
          </Link>
          <Link href="/account#billing" onClick={closeDrawer}>
            <CreditCard size={18} /> 订阅
          </Link>
          <details className="advanced-nav advanced-nav-mobile">
            <summary>进阶</summary>
            <Link href="/claims" onClick={closeDrawer}>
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
