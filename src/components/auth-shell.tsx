import type { ReactNode } from "react";
import { Download, FileText, Link2, Scale } from "lucide-react";

import { BrandMark } from "@/components/brand-mark";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="login-page auth-page">
      <section className="auth-shell">
        <aside className="auth-story" aria-label="KnowTrace 产品说明">
          <div className="auth-brand">
            <BrandMark />
            <span>
              <strong>KnowTrace</strong>
              <small>原始记录 · 来源 · 判断</small>
            </span>
          </div>
          <div className="auth-story-copy">
            <p className="eyebrow">可追溯的知识账本</p>
            <h2>把原文、来源和判断放在一起。</h2>
            <p>先保存材料，再整理结论。日后回看时，仍能找到依据来自哪里。</p>
          </div>
          <div className="auth-trace" aria-hidden="true">
            <div className="auth-trace-card">
              <FileText size={18} />
              <span><strong>原始记录</strong><small>原文不被改写</small></span>
            </div>
            <span className="auth-trace-line" />
            <div className="auth-trace-card">
              <Link2 size={18} />
              <span><strong>来源</strong><small>保留出处与上下文</small></span>
            </div>
            <span className="auth-trace-line" />
            <div className="auth-trace-card is-judgment">
              <Scale size={18} />
              <span><strong>判断</strong><small>结论可以回链复核</small></span>
            </div>
          </div>
          <ul className="auth-story-points">
            <li>保存原文</li>
            <li>保留来源</li>
            <li><Download aria-hidden="true" size={15} />随时导出</li>
          </ul>
        </aside>
        <div className="auth-panel">
          <div className="auth-mobile-brand">
            <BrandMark />
            <span><strong>KnowTrace</strong><small>原始记录 · 来源 · 判断</small></span>
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}
