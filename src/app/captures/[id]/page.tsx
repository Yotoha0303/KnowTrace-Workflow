import { notFound } from "next/navigation";
import { ArrowLeft, Clock3, ContactRound } from "lucide-react";
import Link from "next/link";

import { CaptureWorkspace } from "@/components/capture-workspace";
import { ClaimWorkflowPanel } from "@/components/claim-workflow-panel";
import { SimilarCapturePanel } from "@/components/similar-capture-panel";
import { getCaptureDetail, listCategories } from "@/features/capture/queries";
import { findSimilarCaptures } from "@/features/similarity/queries";
import { getAIDeploymentMode } from "@/server/ai/deployment-mode";

export const dynamic = "force-dynamic";

export default async function CapturePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [capture, categories, similarCaptures] = await Promise.all([
    getCaptureDetail(id),
    listCategories(),
    findSimilarCaptures(id),
  ]);
  if (!capture) notFound();

  return (
    <div className="page-shell detail-page">
      <header className="detail-header">
        <Link className="back-link" href="/"><ArrowLeft size={16} /> 返回收集箱</Link>
        <div className="detail-meta">
          {capture.subject ? <Link href={`/subjects/${encodeURIComponent(capture.subject)}`}><ContactRound size={15} /> {capture.subject}</Link> : null}
          <span><Clock3 size={15} /> 更新于 {new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(capture.updatedAt))}</span>
        </div>
      </header>
      <p className="detail-next-step">
        <strong>下一步：</strong>先确认原始记录；需要时再整理这条记录。相关材料、判断与证据、历史版本都在下方按需展开。
      </p>
      <CaptureWorkspace
        aiDeploymentMode={getAIDeploymentMode()}
        capture={capture}
        categories={categories}
        key={`workspace-${capture.version}-${capture.aiHistory[0]?.id ?? "none"}`}
      />
      <details className="detail-progressive-section">
        <summary>
          <span>相关材料</span>
          <small>{similarCaptures.length} 条相似记录</small>
        </summary>
        <SimilarCapturePanel items={similarCaptures} />
      </details>
      <details className="detail-progressive-section" id="claims">
        <summary>
          <span>形成可引用结论时再用：判断与证据</span>
          <small>{capture.claims.length} 条主张</small>
        </summary>
        <ClaimWorkflowPanel
          captureContent={capture.content}
          captureId={capture.id}
          captureVersion={capture.version}
          claims={capture.claims}
          readOnly={!capture.canManage}
        />
      </details>
      {capture.revisions.length ? (
        <details className="detail-progressive-section">
          <summary>
            <span>历史版本</span>
            <small>{capture.revisions.length} 个版本</small>
          </summary>
          <section className="revision-panel">
            <p className="eyebrow">历史记录</p>
            <h2>版本痕迹</h2>
            <div className="revision-list">
              {capture.revisions.map((revision) => (
                <details key={revision.id}>
                  <summary>版本 {revision.version} · {new Date(revision.createdAt).toLocaleString("zh-CN")}</summary>
                  <h3>{revision.title || "未命名记录"}</h3>
                  <div className="revision-context">
                    <span>对象：{revision.subject || "未填写"}</span>
                    <span>发生时间：{new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Shanghai" }).format(new Date(revision.occurredAt))}</span>
                  </div>
                  <p>{revision.content}</p>
                </details>
              ))}
            </div>
          </section>
        </details>
      ) : null}
    </div>
  );
}
