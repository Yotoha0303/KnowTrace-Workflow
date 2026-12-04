"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Check,
  CircleAlert,
  CircleDot,
  ExternalLink,
  FileCheck2,
  Fingerprint,
  LoaderCircle,
  Scale,
  ShieldCheck,
} from "lucide-react";

import {
  assessSourceAuthorityAction,
  publishReliableKnowledgeAction,
  submitIndependentReviewAction,
} from "@/app/actions";
import type { ActionActor } from "@/features/auth/actor";
import type { ReliabilityDossierDTO } from "@/features/reliability/queries";
import type { SourceAuthorityLevel } from "@/features/reliability/schema";

const authorityLabels: Record<SourceAuthorityLevel, string> = {
  primary: "第一手 / 原始材料",
  official: "官方机构 / 正式发布",
  expert: "专业研究 / 专家来源",
  secondary: "二手报道 / 汇总",
  community: "个人经验 / 社区内容",
  unknown: "尚无法判断",
};

const assessmentLabels = {
  supported: "现有证据支持",
  refuted: "现有证据反驳",
  inconclusive: "证据不足",
} as const;

function AuthorityForm({
  evidence,
}: {
  evidence: ReliabilityDossierDTO["evidence"][number];
}) {
  const router = useRouter();
  const [level, setLevel] = useState<SourceAuthorityLevel>(evidence.authority?.level ?? "unknown");
  const [publisher, setPublisher] = useState(evidence.authority?.publisher ?? "");
  const [rationale, setRationale] = useState(evidence.authority?.rationale ?? "");
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  // spinner 由它驱动，而不是 isPending。
  //
  // 为什么分开：isPending 要等 router.refresh() 期间的重渲染也结束才收敛，
  // 于是按钮「承诺了正在保存却不收尾」，看起来像一直在转（用户报告的
  // 「循环刷新的动画」）。isPending 保留在 disabled 上 —— refresh 期间
  // **本来就该不可点**（否则用户会在旧数据上重复提交）。
  // 见 docs/changes/2026-10-01-剩余refresh站点.md。
  const [submitting, setSubmitting] = useState(false);
  const canSave = publisher.trim().length >= 2 && rationale.trim().length >= 10;

  function save() {
    setMessage("");
    startTransition(async () => {
      setSubmitting(true);
      try {
        const result = await assessSourceAuthorityAction({
          evidenceId: evidence.id,
          level,
          publisher,
          rationale,
        });
        if (!result.ok) {
          setMessage(`保存失败：${result.error.message} 原评估未被覆盖，可修改后重试。`);
          return; // finally 会清掉 submitting；失败不刷新
        }
        setMessage("已保存当前证据版本的来源权威性评估。");
      } finally {
        setSubmitting(false);
      }
      // 刷新仍留在 transition 内：它继续维持 isPending（按钮不可点），
      // 但**不再拖住 spinner**。
      router.refresh();
    });
  }

  return (
    <div className="authority-form">
      <label><span>来源层级（必填）</span><select disabled={isPending} onChange={(event) => setLevel(event.target.value as SourceAuthorityLevel)} value={level}>{Object.entries(authorityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label><span>发布主体（必填，2–300 字）</span><input maxLength={300} onChange={(event) => setPublisher(event.target.value)} placeholder="机构、作者、当事人或材料出具方" value={publisher} /></label>
      <label className="wide"><span>权威性依据（必填，10–1,000 字）</span><textarea maxLength={1_000} onChange={(event) => setRationale(event.target.value)} placeholder="说明它为何属于该层级、可能存在何种利益关系或局限。" rows={3} value={rationale} /><small>{rationale.trim().length} / 1,000</small></label>
      <button className="button button-quiet" disabled={isPending || !canSave} onClick={save} type="button">{submitting ? <LoaderCircle className="processing-spinner" size={14} /> : <FileCheck2 size={14} />}{submitting ? "正在保存…" : evidence.authority ? "更新评估" : "保存评估"}</button>
      {message ? <p aria-live="polite" className="authority-message" role="status">{message}</p> : null}
    </div>
  );
}

export function ReliabilityPanel({
  actor,
  dossier,
}: {
  actor: ActionActor;
  dossier: ReliabilityDossierDTO;
}) {
  const router = useRouter();
  const [decision, setDecision] = useState<"approved" | "changes_requested">("approved");
  const [reviewRationale, setReviewRationale] = useState("");
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  // 两个操作共用 pending 语义（disabled），但**各自**有独立的 submitting 驱动 spinner。
  // 理由同 AuthorityForm：isPending 会被 router.refresh() 拖长，
  // 拿它驱动 spinner 会变成「转不停的圈」。
  // 这里刻意分成两个而不是一个 —— 独立复核与发布是两个不同动作，
  // 共用一个会让「发布」时「独立复核」按钮也转。
  const [submittingReview, setSubmittingReview] = useState(false);
  const [submittingPublish, setSubmittingPublish] = useState(false);
  const review = dossier.review;
  const isConclusionAuthor = review?.reviewerId === actor.id;
  const alreadyReviewedByActor = dossier.independentReviews.some(
    (item) => item.reviewerId === actor.id,
  );
  const canSubmitIndependent =
    actor.authenticated &&
    Boolean(review) &&
    !isConclusionAuthor &&
    !alreadyReviewedByActor &&
    reviewRationale.trim().length >= 10;
  const readinessByCode = new Map(dossier.readiness.map((item) => [item.code, item.passed]));
  const authorityIncomplete = [
    "evidence_count",
    "evidence_current",
    "authority",
    "strong_authority",
    "independent_sources",
  ].some((code) => !readinessByCode.get(code));
  const independentReviewComplete = Boolean(readinessByCode.get("independent_review"));
  const openStep = authorityIncomplete
    ? "authority"
    : !independentReviewComplete
      ? "review"
      : "release";
  const statusTitle = dossier.readyToPublish
    ? "已满足可引用版本门槛"
    : independentReviewComplete
      ? "已完成独立复核，仍有其他门槛"
      : "当前状态：未完成独立复核";

  function submitIndependent() {
    if (!review) return;
    setMessage("");
    startTransition(async () => {
      setSubmittingReview(true);
      try {
        const result = await submitIndependentReviewAction({
          claimReviewId: review.id,
          decision,
          rationale: reviewRationale,
        });
        if (!result.ok) {
          setMessage(`复核未保存：${result.error.message} 当前状态未改变，可稍后重试。`);
          return;
        }
        setReviewRationale("");
        setMessage("独立复核已保存；可引用版本门槛已重新计算。");
      } finally {
        setSubmittingReview(false);
      }
      router.refresh();
    });
  }

  function publish() {
    setMessage("");
    startTransition(async () => {
      setSubmittingPublish(true);
      try {
        const result = await publishReliableKnowledgeAction({ claimId: dossier.claim.id });
        if (!result.ok) {
          setMessage(`未发布：${result.error.message} 当前判断与材料未改变，可稍后重试。`);
          return;
        }
        setMessage(`可引用版本 v${result.data.releaseNumber} 已冻结。`);
      } finally {
        setSubmittingPublish(false);
      }
      router.refresh();
    });
  }

  return (
    <div className="reliability-layout">
      <section className="reliability-summary">
        <div className="reliability-boundary"><ShieldCheck size={18} /><div><strong>{statusTitle}</strong><p>可以随时暂停，稍后从当前状态继续。原始记录、整理建议和人工判断仍可继续使用；未满足门槛前不会标记为可引用版本，也不代表 AI 已证明结论正确。后续出现反例或新材料时，应形成新版本，旧版本保留审计历史。</p></div></div>
        <div className="reliability-claim">
          <span>要验证的判断</span><h2>{dossier.claim.statement}</h2>
          <p><strong>证伪条件</strong>{dossier.claim.falsificationCriteria}</p>
        </div>
        {review ? (
          <div className={`reliability-conclusion is-${review.assessment}`}>
            <header><span>{assessmentLabels[review.assessment]}</span><small>结论 v{review.reviewNumber} · 作者 {review.reviewerName}</small></header>
            <p>{review.rationale}</p>{review.limitations ? <aside><strong>限制与未知</strong>{review.limitations}</aside> : null}
          </div>
        ) : <div className="reliability-empty"><CircleAlert size={17} />当前还没有人工判断。可以先返回补充材料，或暂停在这里；原始记录和整理结果不受影响。</div>}
        <ol aria-label="内容层级" className="reliability-layers">
          <li><strong>原始记录</strong><span>保留原文</span></li>
          <li><strong>整理建议</strong><span>尚未写入判断</span></li>
          <li><strong>人工判断</strong><span>{review ? "已经形成" : "尚未形成"}</span></li>
          <li><strong>可引用版本</strong><span>{dossier.releases.length ? `已有 v${dossier.releases[0]?.releaseNumber}` : "尚未冻结"}</span></li>
        </ol>
      </section>

      <details className="reliability-section reliability-step" open={openStep === "authority"}>
        <summary><span>第 1 步：来源层级与局限</span><small>{authorityIncomplete ? "下一步先处理这里" : "已满足当前门槛"} · {dossier.evidence.length} 条材料</small></summary>
        <div className="reliability-step-body">
        <p className="reliability-help">来源检查只证明摘录与快照匹配，不证明来源权威或结论正确。这里另外记录发布主体、材料层级与局限；评估绑定材料当前版本，材料编辑后必须重做。</p>
        <div className="authority-list">
          {dossier.evidence.map((evidence, index) => (
            <article className="authority-card" key={evidence.id}>
              <header><span>材料 {index + 1} · {evidence.stance === "supports" ? "支持" : evidence.stance === "contradicts" ? "反驳" : "背景"}</span><small>Evidence v{evidence.version} · {evidence.isCurrent ? "快照有效" : "快照已变化"}</small></header>
              <h3>{evidence.sourceTitle}</h3><blockquote>{evidence.excerpt}</blockquote>
              <div className="authority-meta"><span><Fingerprint size={12} />{evidence.sourceIdentity}</span>{evidence.finalUrl.startsWith("http") ? <a href={evidence.finalUrl} rel="noreferrer" target="_blank"><ExternalLink size={12} />来源快照</a> : <span><FileCheck2 size={12} />项目内附件快照</span>}</div>
              {evidence.authority ? <div className="authority-current"><BadgeCheck size={14} /><div><strong>{authorityLabels[evidence.authority.level]} · {evidence.authority.publisher}</strong><p>{evidence.authority.rationale}</p><small>{evidence.authority.assessorName} · {new Date(evidence.authority.createdAt).toLocaleString("zh-CN")}</small></div></div> : null}
              <AuthorityForm evidence={evidence} />
            </article>
          ))}
          {!dossier.evidence.length ? <div className="reliability-empty">当前判断没有冻结材料快照。可以返回判断与材料补充，或先暂停。</div> : null}
        </div>
        </div>
      </details>

      <details className="reliability-section reliability-step independent-review-section" open={openStep === "review"}>
        <summary><span>第 2 步：另一位研究者复核</span><small>{independentReviewComplete ? "已完成" : "未复核，可暂停"}</small></summary>
        <div className="reliability-step-body">
        <p className="reliability-help">复核必须使用与判断作者不同的登录账号，浏览器填写的姓名不能替代服务端身份。没有第二位研究者时，状态会明确保持“未复核”；这不会删除或锁住原始记录与人工判断。</p>
        <div className="independent-review-identity"><span>当前身份</span><strong>{actor.name}</strong><small>{actor.authenticated ? actor.id : "未启用身份化登录，只能进行本地整理"}</small></div>
        {dossier.independentReviews.length ? <div className="independent-review-history">{dossier.independentReviews.map((item) => <article className={`is-${item.decision}${item.isStale ? " is-stale" : ""}`} key={item.id}><header><span>{item.decision === "approved" ? "批准发布" : "要求修改"}{item.isStale ? " · 输入已变化" : ""}</span><small>{item.reviewerName} · {new Date(item.createdAt).toLocaleString("zh-CN")}</small></header><p>{item.rationale}</p></article>)}</div> : null}
        <div className="independent-review-form">
          {!actor.authenticated ? <p className="reliability-blocker"><CircleAlert size={14} />当前为未复核状态。可以暂停；准备形成可引用版本时，再由另一个登录账号复核。</p> : isConclusionAuthor ? <p className="reliability-blocker"><CircleAlert size={14} />当前为未复核状态：判断作者不能复核自己的结论。可以暂停，稍后请另一位研究者处理。</p> : alreadyReviewedByActor ? <p className="reliability-blocker"><ShieldCheck size={14} />当前账号已经复核过此判断版本；需要修改时应退回补充材料并形成新判断。</p> : null}
          <label><span>复核决定（必填）</span><select disabled={isPending || !actor.authenticated || isConclusionAuthor || alreadyReviewedByActor} onChange={(event) => setDecision(event.target.value as typeof decision)} value={decision}><option value="approved">批准形成可引用版本</option><option value="changes_requested">要求退回修改</option></select></label>
          <label><span>复核依据（必填，10–2,000 字）</span><textarea disabled={!actor.authenticated || isConclusionAuthor || alreadyReviewedByActor} maxLength={2_000} onChange={(event) => setReviewRationale(event.target.value)} placeholder="说明是否检查了证伪条件、来源独立性、权威性、反例与适用范围。" rows={4} value={reviewRationale} /><small>{reviewRationale.trim().length} / 2,000</small></label>
          <button className="button button-dark" disabled={isPending || !canSubmitIndependent} onClick={submitIndependent} type="button">{submittingReview ? <LoaderCircle className="processing-spinner" size={15} /> : <Scale size={15} />}保存独立复核</button>
        </div>
        </div>
      </details>

      <details className="reliability-section reliability-step release-readiness-section" open={openStep === "release"}>
        <summary><span>第 3 步：可引用版本门槛</span><small>{dossier.readiness.filter((item) => item.passed).length} / {dossier.readiness.length} 已满足</small></summary>
        <div className="reliability-step-body">
        <ul className="release-checklist">{dossier.readiness.map((item) => <li className={item.passed ? "is-passed" : "is-blocked"} key={item.code}>{item.passed ? <Check size={14} /> : <CircleDot size={14} />}<span>{item.label}</span></li>)}</ul>
        <button className="button button-primary release-button" disabled={isPending || !dossier.readyToPublish} onClick={publish} type="button">{submittingPublish ? <LoaderCircle className="processing-spinner" size={16} /> : <BadgeCheck size={16} />}{submittingPublish ? "正在冻结可引用版本…" : "冻结为可引用版本"}</button>
        {message ? <p aria-live="polite" className="reliability-action-message" role="status">{message}</p> : null}
        {dossier.releases.length ? <div className="release-history"><h3>可引用版本历史</h3>{dossier.releases.map((release) => <article key={release.id}><div><strong>可引用版本 v{release.releaseNumber}</strong><span>{release.publishedByName} · {new Date(release.createdAt).toLocaleString("zh-CN")}</span></div><code>{release.snapshotHash}</code></article>)}</div> : null}
        </div>
      </details>
    </div>
  );
}
