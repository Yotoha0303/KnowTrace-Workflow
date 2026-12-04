"use client";

import Link from "next/link";

import {
  evaluateSensitiveAIRoute,
  type AIRouteTrust,
} from "@/features/virtual-team/roles";

export function VirtualTeamFlow({ variant = "record" }: { variant?: "record" | "topic" }) {
  const steps =
    variant === "topic"
      ? ["原始记录（不可变）", "整理员综合建议", "审计员提示", "检索员回链", "人工确认"]
      : ["原始记录（不可变）", "整理员建议", "审计员提示", "人工确认"];
  return (
    <ol className="virtual-team-flow" aria-label="虚拟团队处理流程">
      {steps.map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ol>
  );
}

export function SensitiveAIRouteGate({
  destinationLabel,
  trust,
  confirmed,
  onConfirmedChange,
}: {
  destinationLabel: string;
  trust: AIRouteTrust;
  confirmed: boolean;
  onConfirmedChange: (confirmed: boolean) => void;
}) {
  if (trust === "local") return null;
  const evaluation = evaluateSensitiveAIRoute({ destinationLabel, trust, confirmed });
  return (
    <div className={`sensitive-route-gate${evaluation.allowed ? " is-allowed" : " is-blocked"}`} role="status">
      <strong>敏感路由门禁</strong>
      <p>
        个人知识库默认按敏感内容处理，保存时不会自动外发。本次目的地：{destinationLabel}。
        {trust === "untrusted_relay"
          ? " 当前标记为中转或不可信线路，已阻断发送。"
          : " 当前标记为可信线路，仍需每次运行前确认。"}
      </p>
      {trust === "trusted" ? (
        <label>
          <input
            checked={confirmed}
            onChange={(event) => onConfirmedChange(event.target.checked)}
            type="checkbox"
          />
          <span>我确认本次将内容发送到{destinationLabel}</span>
        </label>
      ) : (
        <p>
          请改用本地处理，或到 <Link href="/ai-settings">AI 配置</Link> 确认线路可信后再运行。
        </p>
      )}
      {!evaluation.allowed && trust === "trusted" ? <p>{evaluation.reason}</p> : null}
    </div>
  );
}
