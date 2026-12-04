"use client";

import { useState } from "react";

type Props = {
  enabled: boolean;
  disabledReason: string;
  loadError?: boolean;
  status: string | null;
  currentPeriodEnd: string | null;
  scheduledAction: string | null;
  scheduledEffectiveAt: string | null;
};

export function BillingSection(props: Props) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  async function redirectTo(path: string) {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(path, { method: "POST", cache: "no-store" });
      const data = await response.json() as { url?: string; error?: string };
      if (!response.ok || !data.url) throw new Error(data.error || "暂时无法完成请求。");
      const url = new URL(data.url);
      if (url.protocol !== "https:") throw new Error("返回的链接无效。");
      window.location.assign(url.toString());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "暂时无法完成请求。");
      setPending(false);
    }
  }
  const subscribed = props.status && ["active", "trialing", "past_due"].includes(props.status);
  return (
    <section className="billing-section" id="billing" aria-labelledby="billing-heading">
      <div className="billing-copy">
        <h2 id="billing-heading">订阅</h2>
        <p>月订阅，价格与税费在结账页确认。记录、搜索与数据导出继续免费可用。</p>
      </div>
      <div className="billing-state">
        {!props.enabled ? <p role="status">未启用：{props.disabledReason}</p> : props.loadError ? <p role="alert">订阅状态暂时无法读取，请稍后刷新；这不影响记录、搜索与数据导出。</p> : <>
          <p>当前状态：{subscribed ? `月订阅（${props.status}）` : "免费方案"}</p>
          {props.status === "past_due" ? <p role="alert">付款未完成，请进入客户门户更新付款方式。</p> : null}
          {props.scheduledAction === "cancel" && props.scheduledEffectiveAt
            ? <p>取消将于 {formatDate(props.scheduledEffectiveAt)} 生效；此前订阅权益仍有效。</p>
            : props.currentPeriodEnd && subscribed ? <p>当前计费周期至 {formatDate(props.currentPeriodEnd)}。</p> : null}
          <div className="button-row">
            <button className="button button-primary" disabled={pending || Boolean(subscribed)} onClick={() => void redirectTo("/api/billing/checkout")} type="button">
              {pending ? "正在打开…" : subscribed ? "订阅有效" : "开始月订阅"}
            </button>
            <button className="button button-quiet" disabled={pending} onClick={() => void redirectTo("/api/billing/portal")} type="button">客户门户</button>
          </div>
        </>}
        {message ? <p role="alert">{message}</p> : null}
      </div>
    </section>
  );
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeZone: "UTC" }).format(date) : "日期待确认";
}
