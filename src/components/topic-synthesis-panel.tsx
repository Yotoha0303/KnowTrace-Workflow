"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  Check,
  CircleAlert,
  Clock3,
  ExternalLink,
  LoaderCircle,
  PlugZap,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";

import {
  decideTopicSynthesisAction,
  detectCCSwitchAction,
  generateTopicSynthesisAction,
} from "@/app/actions";
import { DEFAULT_CC_SWITCH_BASE_URL } from "@/features/ai-processing/connection";
import {
  aiServiceLabel,
  buildAIConnection,
  defaultAISettingsForDeployment,
  sensitiveRouteInput,
  settingsUseCCSwitch,
  useSavedAISettings,
  type AIProvider,
} from "@/components/ai-settings-store";
import type { AIDeploymentMode } from "@/features/ai-processing/deployment-mode";
import { SensitiveAIRouteGate, VirtualTeamFlow } from "@/components/virtual-team-flow";
import {
  DERIVED_LAYER_STATUS_LABELS,
  evaluateSensitiveAIRoute,
  mapTopicDecision,
} from "@/features/virtual-team/roles";
import type {
  TopicSynthesisDTO,
} from "@/features/topic-synthesis/queries";

const supportLabels = {
  human_review: "人工审核依据",
  candidate_claim: "候选主张依据",
  raw_record: "原始记录依据",
} as const;

function providerLabel(provider: string) {
  return provider === "mock" ? "本地处理" : "AI 生成";
}

export function TopicSynthesisPanel({
  aiDeploymentMode = "local",
  categoryId,
  currentCaptureCount,
  history,
  readOnly = false,
}: {
  aiDeploymentMode?: AIDeploymentMode;
  categoryId: string;
  currentCaptureCount: number;
  history: TopicSynthesisDTO[];
  readOnly?: boolean;
}) {
  const router = useRouter();
  const { settings: savedSettings } = useSavedAISettings();
  const credentials = savedSettings ?? defaultAISettingsForDeployment(aiDeploymentMode);
  const [providerOverride, setProviderOverride] = useState<AIProvider | null>(null);
  const [routeConfirmed, setRouteConfirmed] = useState(false);
  const provider =
    providerOverride ??
    (savedSettings?.defaultProcessing === "ai" ? savedSettings.provider : "mock");
  const [processing, setProcessing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [message, setMessage] = useState("");
  const [connectionMessage, setConnectionMessage] = useState("");
  const [connectionReady, setConnectionReady] = useState(false);
  const [isPending, startTransition] = useTransition();
  const latest = history[0] ?? null;
  const displayed = history.find((item) => item.status === "succeeded" && item.payload) ?? null;
  const payload = displayed?.payload ?? null;

  const captureRefs = new Map(displayed?.captureRefs.map((item) => [item.id, item]) ?? []);
  const claimRefs = new Map(displayed?.claimRefs.map((item) => [item.id, item]) ?? []);
  const busy = processing || isPending;
  const cloudCCSwitchUnavailable =
    aiDeploymentMode === "cloud" &&
    provider !== "mock" &&
    settingsUseCCSwitch(credentials);
  const usesCCSwitch =
    aiDeploymentMode === "local" &&
    provider === "openai" &&
    credentials.openAIConnectionMode !== "api_key";
  const processingMode = provider === "mock" ? "local" : "ai";
  const routeInput = sensitiveRouteInput(credentials, provider, routeConfirmed);
  const sensitiveRouteEvaluation = evaluateSensitiveAIRoute(routeInput);
  const routeEvaluation = cloudCCSwitchUnavailable
    ? {
        allowed: false,
        reason:
          "旧配置选择了 CC-Switch，但云端模式不能使用它。请到 AI 配置改选云端直连预设或自定义 API；本地处理仍可使用。",
      }
    : sensitiveRouteEvaluation;

  useEffect(() => {
    if (!processing) return;
    const startedAt = Date.now();
    const timer = window.setInterval(
      () => setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1_000)),
      500,
    );
    return () => window.clearInterval(timer);
  }, [processing]);

  useEffect(() => {
    if (!usesCCSwitch) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setConnectionMessage("正在确认 AI 服务可用性…");
      setConnectionReady(false);
      void detectCCSwitchAction({
        baseURL: credentials.ccSwitchBaseURL.trim() || DEFAULT_CC_SWITCH_BASE_URL,
      }).then((result) => {
        if (cancelled) return;
        if (result.ok) {
          const routeUsable =
            result.data.directMessagesCompatible || result.data.routeActive;
          setConnectionReady(routeUsable);
          setConnectionMessage(
            routeUsable
              ? "AI 服务已就绪，可直接生成。"
              : "AI 服务暂不可用；请检查 AI 配置，或改用本地处理。",
          );
        } else {
          setConnectionMessage(result.error.message);
        }
      });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    credentials.ccSwitchBaseURL,
    credentials.ccSwitchCodexModel,
    credentials.ccSwitchToken,
    usesCCSwitch,
  ]);

  function changeProcessingMode(mode: "local" | "ai") {
    setRouteConfirmed(false);
    setProviderOverride(
      mode === "local" ? "mock" : savedSettings?.provider ?? "openai",
    );
    setConnectionMessage("");
    setConnectionReady(false);
  }

  function failureBoundary() {
    return provider === "mock"
      ? "原始记录与已有档案已保留，未被覆盖。本地处理不产生外部模型费用。"
      : "原始记录与已有档案已保留，未被覆盖。KnowTrace 无法确认外部 AI 服务是否已收费或消耗额度；再次生成会发起新请求，可能再次产生费用或消耗额度。";
  }

  function connectionForRequest() {
    return buildAIConnection(credentials, provider);
  }

  function generate() {
    setMessage("");
    if (!routeEvaluation.allowed) {
      setMessage(routeEvaluation.reason);
      return;
    }
    setProcessing(true);
    setElapsedSeconds(0);
    startTransition(async () => {
      try {
        const result = await generateTopicSynthesisAction({
          categoryId,
          provider,
          connection: connectionForRequest(),
          sensitiveDataRoute: routeInput,
        });
        if (!result.ok) {
          setMessage(`生成失败：${result.error.message} ${failureBoundary()}`);
          return;
        }
        setMessage("主题档案已生成，请检查引用与边界后决定是否接受。");
        router.refresh();
      } catch {
        setMessage(`生成失败：请求未完成。${failureBoundary()}`);
      } finally {
        setProcessing(false);
      }
    });
  }

  function decide(decision: "accepted" | "rejected") {
    if (!displayed) return;
    setMessage("");
    startTransition(async () => {
      const result = await decideTopicSynthesisAction({
        synthesisId: displayed.id,
        decision,
      });
      if (!result.ok) {
        setMessage(result.error.message);
        return;
      }
      setMessage(decision === "accepted" ? "已接受为当前主题档案。" : "已驳回该主题档案。");
      router.refresh();
    });
  }

  return (
    <section className="topic-synthesis-panel" aria-label="AI 主题综合档案">
      <header className="topic-synthesis-heading">
        <div>
          <p className="eyebrow">按需生成</p>
          <h2>主题综合档案</h2>
          <p>综合当前 {currentCaptureCount} 条活跃记录；生成结果必须回链到输入，接受前不会成为当前档案。</p>
        </div>
        <Bot size={24} />
      </header>

      {readOnly ? (
        <div className="claim-boundary-notice">
          <strong>管理员共享主题为只读</strong>
          <p>你可以查看当前主题档案及来源，但不能重新生成、接受或驳回。</p>
        </div>
      ) : <div className="topic-synthesis-controls">
        <VirtualTeamFlow variant="topic" />
        <label>
          <span>处理方式</span>
          <select aria-label="处理方式" disabled={busy} onChange={(event) => changeProcessingMode(event.target.value as "local" | "ai")} value={processingMode}>
            <option value="local">本地处理（不调用外部 AI）</option>
            <option value="ai">AI 生成（自动使用已配置服务）</option>
          </select>
        </label>
        <p className="ai-data-boundary">
          {provider === "mock"
            ? "数据去向：本地处理，不发送到外部 AI。费用/额度：不产生外部模型费用。"
            : "数据去向：当前主题的记录、主张与人工结论快照会发送到已配置的 AI 服务。费用/额度：由该服务决定，当前无法确认；失败后重试会发起新请求，可能再次产生费用或消耗额度。"}
        </p>
        <div className="ai-config-link-row">
          <span>
            {cloudCCSwitchUnavailable
              ? "旧配置为 CC-Switch，云端模式已阻断，请改选云端服务。"
              : savedSettings
                ? "使用 AI 配置中保存的服务。"
                : "尚未保存 AI 配置；选择 AI 时将尝试默认服务。"}
          </span>
          <Link href="/ai-settings">AI 配置</Link>
        </div>
        <SensitiveAIRouteGate
          confirmed={routeConfirmed}
          destinationLabel={aiServiceLabel(credentials)}
          onConfirmedChange={setRouteConfirmed}
          trust={routeInput.trust}
        />
        {usesCCSwitch ? (
          <div className={`topic-connection-status${connectionReady ? " is-ready" : ""}`} role="status">
            <PlugZap size={14} /><span>{connectionMessage || "等待检测"}</span>
          </div>
        ) : null}
        <button className="button button-dark" disabled={busy || currentCaptureCount === 0 || !routeEvaluation.allowed || (usesCCSwitch && !connectionReady)} onClick={generate} type="button">
          {processing ? <LoaderCircle className="processing-spinner" size={16} /> : <Sparkles size={16} />}
          {processing ? `正在综合 ${elapsedSeconds}s` : usesCCSwitch && !connectionReady ? "正在确认 AI 服务可用性" : displayed ? "基于当前输入重新生成" : "生成主题综合档案"}
        </button>
        {processing ? <p className="topic-processing-note" role="status">正在读取保存的记录、主张与人工结论，随后校验结构化引用…</p> : null}
      </div>}

      {latest?.status === "failed" ? (
        <div className="topic-synthesis-warning"><CircleAlert size={16} /><span>最近一次生成失败：{latest.errorCode || "未知错误"}。原始记录与已有成功档案仍被保留。{latest.provider === "mock" ? "本地处理不产生外部模型费用。" : "KnowTrace 无法确认外部 AI 服务是否已收费或消耗额度；再次生成会发起新请求，可能再次产生费用或消耗额度。"}</span></div>
      ) : null}

      {displayed && payload ? (
        <article className={`topic-synthesis-result${displayed.isStale ? " is-stale" : ""}`}>
          <header>
            <div>
              <span className={`topic-decision is-${displayed.decision}`}>{displayed.decision === "accepted" ? "已接受" : displayed.decision === "rejected" ? "已驳回" : "待决定"}</span>
              {displayed.isStale ? <b><RotateCcw size={13} /> 输入已变化</b> : null}
            </div>
            <small>{providerLabel(displayed.provider)} · {new Date(displayed.createdAt).toLocaleString("zh-CN")}</small>
          </header>
          <p className="derived-layer-meta">
            角色：整理员 + 审计员 + 检索员 · 来源记录：{displayed.captureRefs.map((item) => item.id).join(", ") || "无"} · 处理：{displayed.provider === "mock" ? "本地处理" : displayed.model} · 生成：{displayed.createdAt} · 状态：{DERIVED_LAYER_STATUS_LABELS[mapTopicDecision(displayed.decision, displayed.isStale)]}
          </p>
          <p className="topic-overview">{payload.overview}</p>
          {payload.established_points.length ? (
            <section><h3>当前可归纳要点</h3><div className="topic-point-list">{payload.established_points.map((point, index) => (
              <div key={`${point.text}-${index}`}><header><span>{supportLabels[point.support_basis]}</span></header><p>{point.text}</p><div className="topic-source-links">
                {point.source_capture_ids.map((id) => <Link href={`/captures/${id}`} key={id}><ExternalLink size={11} />{captureRefs.get(id)?.title || "原始记录"}</Link>)}
                {point.claim_ids.map((id) => { const claim = claimRefs.get(id); return claim ? <Link href={`/captures/${claim.captureId}#claims`} key={id}><ShieldCheck size={11} />{claim.statement}</Link> : null; })}
              </div></div>
            ))}</div></section>
          ) : null}
          {payload.tensions.length ? <section><h3>冲突与边界</h3><ul>{payload.tensions.map((item, index) => <li key={`${item.text}-${index}`}>{item.text}</li>)}</ul></section> : null}
          {payload.chronology.length ? <section><h3>时间脉络</h3><div className="topic-chronology">{payload.chronology.map((item, index) => <div key={`${item.occurred_at}-${index}`}><time><Clock3 size={12} />{new Date(item.occurred_at).toLocaleDateString("zh-CN")}</time><p>{item.text}</p><div className="topic-source-links">{item.source_capture_ids.map((id) => <Link href={`/captures/${id}`} key={id}>{captureRefs.get(id)?.title || "查看记录"}</Link>)}</div></div>)}</div></section> : null}
          <div className="topic-followup-grid">
            <section><h3>尚待回答</h3>{payload.open_questions.length ? <ol>{payload.open_questions.map((item) => <li key={item}>{item}</li>)}</ol> : <p>当前没有额外问题。</p>}</section>
            <section><h3>建议下一步</h3>{payload.next_steps.length ? <ol>{payload.next_steps.map((item) => <li key={item}>{item}</li>)}</ol> : <p>当前没有额外行动建议。</p>}</section>
          </div>
          <footer><ShieldCheck size={14} /><span>{payload.boundary_notice}</span><small>{displayed.sourceCaptureCount} 条记录 · {displayed.sourceClaimCount} 条主张{displayed.sourceTruncated ? " · 输入因长度上限已截断" : ""}</small></footer>
          {!readOnly && displayed.decision === "pending" ? (
            <div className="topic-synthesis-actions">
              <button className="button button-quiet" disabled={busy || displayed.isStale} onClick={() => decide("rejected")} type="button"><X size={15} /> 驳回</button>
              <button className="button button-primary" disabled={busy || displayed.isStale} onClick={() => decide("accepted")} type="button"><Check size={15} /> 接受为当前档案</button>
              {displayed.isStale ? <span>输入变化后不能接受旧档案，请重新生成。</span> : null}
            </div>
          ) : null}
        </article>
      ) : (
        <div className="topic-synthesis-empty"><Sparkles size={20} /><div><strong>尚未生成主题综合档案</strong><p>可以先用本地处理验证流程；选择 AI 生成时，外部 AI 只会收到该主题的当前输入快照。</p></div></div>
      )}

      {message ? <p className="form-error action-message">{message}</p> : null}
      {history.length ? <details className="topic-synthesis-history"><summary>生成历史 · {history.length}</summary>{history.map((item) => <div key={item.id}><span>{providerLabel(item.provider)} · {item.status === "succeeded" ? item.decision === "accepted" ? "已接受" : item.decision === "rejected" ? "已驳回" : "待决定" : item.status === "failed" ? "失败" : "处理中"}{item.isStale ? " · 输入已变化" : ""}</span><small>{new Date(item.createdAt).toLocaleString("zh-CN")}</small></div>)}</details> : null}
    </section>
  );
}
