"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  Bot,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  PlugZap,
  Save,
  Trash2,
} from "lucide-react";

import {
  checkCustomAIAddressAction,
  fetchCustomAIModelsAction,
  testAIThreeLayerAction,
} from "@/app/actions";
import { normalizeCustomAIBaseURL } from "@/features/ai-processing/connection";
import type { AIDeploymentMode } from "@/features/ai-processing/deployment-mode";
import {
  aiServiceLabel,
  clearAISettings,
  defaultAISettingsForDeployment,
  saveAISettings,
  useSavedAISettings,
  type AISettings,
  type CustomAIProtocol,
} from "@/components/ai-settings-store";

type ServiceChoice = "openai" | "deepseek" | "custom";
type Status = { kind: "idle" | "success" | "error" | "info"; message: string };
type ConnectionStage = {
  id: "connection" | "route" | "model";
  label: string;
  status: "passed" | "failed" | "skipped";
  message: string;
};
type ConnectionStatus = {
  phase: "idle" | "checking" | "reachable" | "testing" | "ready" | "error";
  message: string;
  stages?: ConnectionStage[];
};

function withoutSecrets(settings: AISettings): AISettings {
  return {
    ...settings,
    openAIKey: "",
    ccSwitchToken: "",
    deepSeekKey: "",
    customKey: "",
  };
}

function serviceChoice(settings: AISettings): ServiceChoice {
  if (settings.provider === "deepseek") return "deepseek";
  if (settings.provider === "custom") return "custom";
  return "openai";
}

export function AISettingsPanel({
  deploymentMode = "local",
}: {
  deploymentMode?: AIDeploymentMode;
}) {
  const { settings: saved } = useSavedAISettings();
  const [draft, setDraft] = useState<AISettings | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle", message: "" });
  const [confirmClear, setConfirmClear] = useState(false);
  const [defaultProcessingNotice, setDefaultProcessingNotice] = useState("");
  const [connection, setConnection] = useState<ConnectionStatus>({
    phase: "idle",
    message: "尚未检测。",
  });
  const [isTesting, startTesting] = useTransition();
  const [customAddressStatus, setCustomAddressStatus] = useState<Status>({ kind: "idle", message: "" });
  const [customModelStatus, setCustomModelStatus] = useState<Status>({ kind: "idle", message: "" });
  const [customModels, setCustomModels] = useState<string[]>([]);
  const [checkingCustomAddress, setCheckingCustomAddress] = useState(false);
  const [fetchingCustomModels, setFetchingCustomModels] = useState(false);

  const defaultSettings = defaultAISettingsForDeployment(deploymentMode);
  const rawSettings = draft ?? (saved ? withoutSecrets(saved) : defaultSettings);
  const settings: AISettings = {
    ...rawSettings,
    configurationMode: "cloud",
    provider: rawSettings.provider === "custom" || rawSettings.provider === "deepseek" ? rawSettings.provider : "openai",
    openAIConnectionMode: "api_key",
  };
  const choice = serviceChoice(settings);
  const hasSavedSecret = Boolean(
    saved?.rememberCredentials &&
      (saved.openAIKey ||
        saved.ccSwitchToken ||
        saved.deepSeekKey ||
        saved.customKey),
  );
  const dirty = useMemo(() => {
    if (!draft) return false;
    const baseline = saved ? withoutSecrets(saved) : defaultSettings;
    return JSON.stringify(draft) !== JSON.stringify(baseline);
  }, [defaultSettings, draft, saved]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);


  function update(patch: Partial<AISettings>) {
    setDraft({ ...settings, ...patch });
    setStatus({ kind: "idle", message: "" });
    setConfirmClear(false);
    if (
      "openAIKey" in patch ||
      "openAIModel" in patch ||
      "deepSeekKey" in patch ||
      "deepSeekModel" in patch ||
      "customDisplayName" in patch ||
      "customProtocol" in patch ||
      "customBaseURL" in patch ||
      "customModel" in patch ||
      "customKey" in patch
    ) {
      setConnection({ phase: "idle", message: "配置已变化，等待重新检测。" });
    }
    if ("customProtocol" in patch || "customBaseURL" in patch || "customKey" in patch) {
      setCustomAddressStatus({ kind: "idle", message: "" });
      setCustomModelStatus({ kind: "idle", message: "" });
      setCustomModels([]);
    }
  }

  function chooseDefaultProcessing(next: AISettings["defaultProcessing"]) {
    const label = next === "ai" ? "AI 服务" : "本地处理";
    if (settings.defaultProcessing === next) {
      setDefaultProcessingNotice(`当前已选择${label}。`);
      return;
    }
    update({ defaultProcessing: next });
    setDefaultProcessingNotice(`已切换为${label}，点击页面下方“保存配置”后生效。`);
  }

  function chooseService(next: ServiceChoice) {
    if (next === "deepseek") {
      update({ provider: "deepseek", configurationMode: "cloud" });
    } else if (next === "custom") {
      // A newly selected custom route is untrusted until the user
      // explicitly reviews it and changes the sensitive-route boundary.
      update({
        provider: "custom",
        configurationMode: "cloud",
        externalTrust: "untrusted_relay",
      });
    } else {
      update({
        provider: "openai",
        configurationMode: "cloud",
        openAIConnectionMode: "api_key",
      });
    }
    setConnection({ phase: "idle", message: "尚未检测。" });
  }

  function mergedSettings(): AISettings {
    if (!saved || !settings.rememberCredentials) return settings;
    return {
      ...settings,
      openAIKey: settings.openAIKey || saved.openAIKey,
      ccSwitchToken: settings.ccSwitchToken || saved.ccSwitchToken,
      deepSeekKey: settings.deepSeekKey || saved.deepSeekKey,
      customKey: settings.customKey || saved.customKey,
    };
  }

  function save() {
    if (choice === "custom") {
      const merged = mergedSettings();
      if (!settings.customModel.trim()) {
        setStatus({ kind: "error", message: "请填写自定义 API 模型。" });
        return;
      }
      try {
        normalizeCustomAIBaseURL(settings.customBaseURL);
      } catch (error) {
        setStatus({
          kind: "error",
          message:
            error instanceof Error
              ? error.message
              : "自定义 API Base URL 无效。",
        });
        return;
      }
      if (!merged.customKey.trim()) {
        setStatus({
          kind: "error",
          message: "请填写自定义 API Key；留空只会保留此前已保存的 Key。",
        });
        return;
      }
      if (!settings.rememberCredentials) {
        setStatus({
          kind: "error",
          message:
            "自定义 API 没有服务端兜底配置。请勾选“仅在当前浏览器标签页记住凭据”后保存，否则 Key 会被清除且无法使用。",
        });
        return;
      }
    }
    const enteredSecret = Boolean(
      settings.openAIKey ||
        settings.ccSwitchToken ||
        settings.deepSeekKey ||
        settings.customKey,
    );
    if (!saveAISettings(mergedSettings())) {
      setStatus({
        kind: "error",
        message:
          "保存失败：浏览器拒绝写入当前标签页存储。当前填写已保留，尚未保存；请检查浏览器存储设置后重试。",
      });
      return;
    }
    setDraft(null);
    setStatus({
      kind: "success",
      message:
        enteredSecret && !settings.rememberCredentials
          ? "服务选择已保存，但新填写的 API Key / 令牌未保存，离开此页后将清除；日常 AI 动作只能尝试服务端配置。"
          : settings.rememberCredentials
            ? "配置已保存。凭据仅保存在当前浏览器标签页，关闭标签页后清除；不会同步到账户或其他设备。"
            : "配置已保存。记录整理、可靠性审查和主题综合将使用这组设置；尚未测试连接。",
    });
  }

  function testCloudConnection() {
    const merged = mergedSettings();
    setConnection({
      phase: "testing",
      message: "正在依次测试 Base URL、模型获取和模型最小交互，不发送你的记录…",
      stages: [],
    });
    startTesting(async () => {
      const input =
        choice === "deepseek"
            ? {
                provider: "deepseek" as const,
                apiKey: merged.deepSeekKey,
                model: merged.deepSeekModel.trim(),
              }
            : {
                provider: "openai" as const,
                apiKey: merged.openAIKey,
                model: merged.openAIModel.trim(),
              };
      const result = await testAIThreeLayerAction(input);
      if (result.ok && result.data.passed) {
        const modelListFailed = result.data.stages.some(
          (stage) => stage.id === "route" && stage.status === "failed",
        );
        setConnection({
          phase: "ready",
          message: modelListFailed
            ? `最小交互通过（${result.data.latencyMs}ms）；模型列表不可用或未包含该模型，详见第二层。`
            : `三层测试通过（模型响应 ${result.data.latencyMs}ms）。`,
          stages: result.data.stages,
        });
      } else if (result.ok) {
        const failed = result.data.stages.find((stage) => stage.status === "failed");
        setConnection({
          phase: "error",
          message: `三层测试停在“${failed?.label ?? "未知"}”层，当前填写已保留。`,
          stages: result.data.stages,
        });
      } else {
        setConnection({
          phase: "error",
          message: `测试未通过，当前填写已保留。${result.error.message}`,
        });
      }
    });
  }

  async function checkCustomAddress() {
    const merged = mergedSettings();
    setCheckingCustomAddress(true);
    setCustomAddressStatus({ kind: "info", message: "正在单独检查请求地址是否可访问…" });
    try {
      const result = await checkCustomAIAddressAction({
        protocol: merged.customProtocol,
        baseURL: merged.customBaseURL.trim(),
        apiKey: merged.customKey.trim(),
      });
      setCustomAddressStatus(
        result.ok
          ? { kind: result.data.status === 401 || result.data.status === 403 ? "error" : "success", message: result.data.message }
          : { kind: "error", message: result.error.message },
      );
    } finally {
      setCheckingCustomAddress(false);
    }
  }

  async function fetchCustomModels() {
    const merged = mergedSettings();
    setFetchingCustomModels(true);
    setCustomModelStatus({ kind: "info", message: "正在获取模型列表…" });
    try {
      const result = await fetchCustomAIModelsAction({
        protocol: merged.customProtocol,
        baseURL: merged.customBaseURL.trim(),
        apiKey: merged.customKey.trim(),
      });
      if (result.ok) {
        setCustomModels(result.data.models);
        setCustomModelStatus({
          kind: "success",
          message: `已获取 ${result.data.models.length} 个模型（${result.data.latencyMs}ms），请选择模型。`,
        });
      } else {
        setCustomModels([]);
        setCustomModelStatus({ kind: "error", message: result.error.message });
      }
    } finally {
      setFetchingCustomModels(false);
    }
  }

  function renderCloudThreeLayerTest() {
    return (
      <>
        {connection.stages?.length || connection.phase === "testing" || connection.phase === "error" || connection.phase === "ready" ? (
          <div aria-live="polite" className={`connection-check is-${connection.phase}`} role="status">
            {connection.phase === "testing" ? (
              <LoaderCircle className="processing-spinner" size={19} />
            ) : connection.phase === "ready" ? (
              <CircleCheck size={19} />
            ) : (
              <CircleAlert size={19} />
            )}
            <div>
              <strong>{connection.phase === "ready" ? "三层测试通过" : connection.phase === "testing" ? "正在三层测试" : "三层测试未通过"}</strong>
              <p>{connection.message}</p>
              {connection.stages?.length ? (
                <ol className="connection-test-stages">
                  {connection.stages.map((stage, index) => (
                    <li className={`is-${stage.status}`} key={stage.id}>
                      <span>{index + 1}. {stage.label}</span>
                      <small>{stage.message}</small>
                    </li>
                  ))}
                </ol>
              ) : null}
            </div>
          </div>
        ) : null}
        <button
          className="button button-quiet connection-test-button"
          disabled={isTesting}
          onClick={testCloudConnection}
          type="button"
        >
          {isTesting ? <LoaderCircle className="processing-spinner" size={16} /> : <PlugZap size={16} />}
          {isTesting ? "正在三层测试" : "三层测试"}
        </button>
        <p className="ai-settings-note">
          依次测试 Base URL 连接、模型获取、模型最小交互；只发送固定测试文本，不发送你的记录。最小交互会产生一次很小的模型调用。
        </p>
      </>
    );
  }

  function clear() {
    if (!clearAISettings()) {
      setStatus({
        kind: "error",
        message: "清除失败：浏览器拒绝修改当前标签页存储，原配置可能仍在。",
      });
      return;
    }
    setDraft(null);
    setConfirmClear(false);
    setConnection({ phase: "idle", message: "尚未检测。" });
    setStatus({
      kind: "success",
      message: "已清除当前标签页的 AI 配置。本地处理不受影响；服务端配置、账户和订阅均未改变。",
    });
  }

  return (
    <div className="ai-settings-layout">
      <section className="ai-settings-card" aria-label="AI 配置状态">
        <dl className="ai-settings-summary">
          <div>
            <dt>默认处理</dt>
            <dd>{settings.defaultProcessing === "ai" ? "AI 服务" : "本地处理"}</dd>
          </div>
          <div>
            <dt>AI 服务</dt>
            <dd>{saved ? `${aiServiceLabel(settings)} · ${settings.externalTrust === "trusted" ? "已确认敏感内容授权" : "未确认敏感内容授权"}` : "尚未保存"}</dd>
          </div>
          <div>
            <dt>凭据</dt>
            <dd>
              {hasSavedSecret
                ? "已保存（不回显）"
                : settings.rememberCredentials
                  ? "保存时记住"
                  : "不保存"}
            </dd>
          </div>
        </dl>
        <p className="ai-settings-note">
          这里统一设置记录整理、可靠性审查和主题综合使用的 AI
          服务。日常页面只选择本次使用本地处理或 AI，不再重复填写供应商配置。
          配置只适用于当前标签页中的所有工作区，不同步到账户、其他设备或其他浏览器。
        </p>
      </section>

      <section className="ai-settings-card">
        <h2>默认处理方式</h2>
        <div className="ai-settings-options">
          <label>
            <input
              checked={settings.defaultProcessing === "local"}
              name="default-processing"
              onChange={() => chooseDefaultProcessing("local")}
              onClick={() => chooseDefaultProcessing("local")}
              type="radio"
            />
            <span>
              <strong>本地处理</strong>
              <small>不调用外部 AI，不发送记录。</small>
            </span>
          </label>
          <label>
            <input
              checked={settings.defaultProcessing === "ai"}
              name="default-processing"
              onChange={() => chooseDefaultProcessing("ai")}
              onClick={() => chooseDefaultProcessing("ai")}
              type="radio"
            />
            <span>
              <strong>AI 服务</strong>
              <small>使用下方配置；日常页面仍可临时改回本地处理。</small>
            </span>
          </label>
        </div>
        {defaultProcessingNotice ? (
          <p aria-live="polite" className="ai-settings-note">
            {defaultProcessingNotice}
          </p>
        ) : null}
      </section>

      <section className="ai-settings-card">
        <h2>AI 服务</h2>
        <div className="ai-settings-options">
          <label>
            <input
              checked={choice === "openai"}
              name="ai-service"
              onChange={() => chooseService("openai")}
              type="radio"
            />
            <span>
              <strong>OpenAI API Key</strong>
              <small>留空时将尝试服务端配置；本页无法确认服务端是否已配置。</small>
            </span>
          </label>
          <label>
            <input
              checked={choice === "deepseek"}
              name="ai-service"
              onChange={() => chooseService("deepseek")}
              type="radio"
            />
            <span>
              <strong>DeepSeek</strong>
              <small>留空时将尝试服务端配置；本页无法确认服务端是否已配置。</small>
            </span>
          </label>
          <label>
            <input
              checked={choice === "custom"}
              name="ai-service"
              onChange={() => chooseService("custom")}
              type="radio"
            />
            <span>
              <strong>自定义 API</strong>
              <small>填写显示名称、上游格式、HTTPS 公网请求地址、模型和 Key。API 提供者为第三方，请妥善使用。</small>
            </span>
          </label>
        </div>

        {choice === "openai" ? (
          <div className="ai-settings-fields">
            <label className="credential-field">
              <span>OpenAI API Key</span>
              <input
                aria-label="OpenAI API Key"
                autoComplete="off"
                onChange={(event) => update({ openAIKey: event.target.value })}
                placeholder={
                  saved?.openAIKey
                    ? "已保存（不回显）；留空保留"
                    : "留空尝试服务端配置"
                }
                type="password"
                value={settings.openAIKey}
              />
            </label>
            <label className="credential-field">
              <span>模型 ID（可选）</span>
              <input
                aria-label="OpenAI 模型 ID"
                onChange={(event) => update({ openAIModel: event.target.value })}
                placeholder="留空使用服务端默认模型"
                value={settings.openAIModel}
              />
            </label>
            {renderCloudThreeLayerTest()}
          </div>
        ) : null}

        {choice === "deepseek" ? (
          <div className="ai-settings-fields">
            <label className="credential-field">
              <span>DeepSeek API Key</span>
              <input
                aria-label="DeepSeek API Key"
                autoComplete="off"
                onChange={(event) => update({ deepSeekKey: event.target.value })}
                placeholder={
                  saved?.deepSeekKey
                    ? "已保存（不回显）；留空保留"
                    : "留空尝试服务端配置"
                }
                type="password"
                value={settings.deepSeekKey}
              />
            </label>
            <label className="credential-field">
              <span>模型 ID（可选）</span>
              <input
                aria-label="DeepSeek 模型 ID"
                onChange={(event) =>
                  update({ deepSeekModel: event.target.value })
                }
                placeholder="留空使用服务端默认模型"
                value={settings.deepSeekModel}
              />
            </label>
            {renderCloudThreeLayerTest()}
          </div>
        ) : null}

        {choice === "custom" ? (
          <div className="ai-settings-fields">
            <label className="credential-field">
              <span>显示名称</span>
              <input
                aria-label="自定义 API 显示名称"
                maxLength={80}
                onChange={(event) =>
                  update({ customDisplayName: event.target.value })
                }
                placeholder="例如：我的 API 服务"
                value={settings.customDisplayName}
              />
            </label>
            <label className="credential-field">
              <span>上游格式</span>
              <select
                aria-label="自定义 API 上游格式"
                onChange={(event) =>
                  update({
                    customProtocol: event.target.value as CustomAIProtocol,
                  })
                }
                value={settings.customProtocol}
              >
                <option value="openai_chat_completions">
                  OpenAI-compatible Chat Completions
                </option>
                <option value="anthropic_messages">Anthropic Messages</option>
                <option value="openai_responses">OpenAI Responses</option>
              </select>
            </label>
            <label className="credential-field">
              <span>请求地址</span>
              <input
                aria-label="自定义 API 请求地址"
                autoComplete="off"
                inputMode="url"
                onChange={(event) =>
                  update({ customBaseURL: event.target.value })
                }
                placeholder="https://api.example.com/v1"
                type="url"
                value={settings.customBaseURL}
              />
              <small>
                只允许 HTTPS 公网地址；拒绝 localhost、私网、link-local、云元数据地址、URL 账号密码、查询参数和锚点。服务端还会校验 DNS 解析结果并拒绝重定向。
              </small>
            </label>
            <div className="custom-api-actions">
              <button
                className="button button-quiet"
                disabled={checkingCustomAddress}
                onClick={() => void checkCustomAddress()}
                type="button"
              >
                {checkingCustomAddress ? <LoaderCircle className="processing-spinner" size={16} /> : <PlugZap size={16} />}
                {checkingCustomAddress ? "正在检查地址" : "检查地址"}
              </button>
              <button
                className="button button-quiet"
                disabled={fetchingCustomModels}
                onClick={() => void fetchCustomModels()}
                type="button"
              >
                {fetchingCustomModels ? <LoaderCircle className="processing-spinner" size={16} /> : <Bot size={16} />}
                {fetchingCustomModels ? "正在获取模型" : "获取模型列表"}
              </button>
            </div>
            {customAddressStatus.message ? (
              <p aria-live="polite" className={`ai-settings-status is-${customAddressStatus.kind}`} role="status">
                {customAddressStatus.message}
              </p>
            ) : null}
            <label className="credential-field">
              <span>API Key</span>
              <input
                aria-label="自定义 API Key"
                autoComplete="off"
                onChange={(event) => update({ customKey: event.target.value })}
                placeholder={
                  saved?.customKey
                    ? "已保存（不回显）；留空保留"
                    : "填写自定义 API Key"
                }
                type="password"
                value={settings.customKey}
              />
            </label>
            <label className="credential-field">
              <span>模型</span>
              {customModels.length > 0 ? (
                <select
                  aria-label="自定义 API 模型"
                  onChange={(event) => update({ customModel: event.target.value })}
                  value={settings.customModel}
                >
                  {settings.customModel && !customModels.includes(settings.customModel) ? (
                    <option value={settings.customModel}>{settings.customModel}（当前填写）</option>
                  ) : null}
                  {customModels.map((model) => (
                    <option key={model} value={model}>{model}</option>
                  ))}
                </select>
              ) : (
                <input
                  aria-label="自定义 API 模型"
                  onChange={(event) =>
                    update({ customModel: event.target.value })
                  }
                  placeholder="获取模型列表后选择，或手动填写模型 ID"
                  value={settings.customModel}
                />
              )}
            </label>
            {customModelStatus.message ? (
              <p aria-live="polite" className={`ai-settings-status is-${customModelStatus.kind}`} role="status">
                {customModelStatus.message}
              </p>
            ) : null}
            <p className="ai-settings-note">
              地址检查与模型获取分开执行，不再发送模型最小交互。API 提供者为第三方，请妥善使用；敏感个人知识默认不会发送，只有你明确确认敏感内容授权后，每次运行仍需确认目的地。
            </p>
          </div>
        ) : null}

        <label className="credential-memory">
          <input
            checked={settings.rememberCredentials}
            onChange={(event) =>
              update({ rememberCredentials: event.target.checked })
            }
            type="checkbox"
          />
          <span>
            仅在当前浏览器标签页记住凭据
            <small>
              不勾选时，新填写的 Key / 令牌只用于当前填写与测试，保存后不保留。
            </small>
          </span>
        </label>
      </section>

      <section className="ai-settings-card">
        <h2>敏感路由边界</h2>
        <p className="ai-settings-note">
          个人知识库默认按敏感内容处理，保存时不会自动外发。API 提供者为第三方，请妥善使用；本地处理不发送记录，外部 AI 每次运行前都会显示目的地并要求确认。
        </p>
        <div className="connection-check" role="note">
          <CircleAlert size={19} />
          <div>
            <strong>{settings.externalTrust === "trusted" ? "已确认敏感内容授权" : "未确认敏感内容授权（默认）"}</strong>
            <p>{settings.externalTrust === "trusted" ? "外部 AI 每次运行前仍会显示目的地并要求确认。" : "默认阻断第三方 API；每次外部 AI 运行前，需在警告中勾选“我已知道风险”并确认本次目的地。"}</p>
          </div>
        </div>
      </section>

      <section className="ai-settings-card">
        <h2>数据去向与费用边界</h2>
        <dl className="ai-settings-boundaries">
          <div>
            <dt>本地处理</dt>
            <dd>不发送到外部 AI，不产生外部模型费用。</dd>
          </div>
          <div>
            <dt>敏感路由</dt>
            <dd>未勾选风险确认时不会发送；每次运行前都必须确认本次目的地。</dd>
          </div>
          <div>
            <dt>AI 整理</dt>
            <dd>已保存的标题、原文、内容类型和分类信息发送到所选 AI 服务。</dd>
          </div>
          <div>
            <dt>AI 可靠性审查</dt>
            <dd>主张、已采纳且来源检查通过的证据快照及最新人工审查信息发送到所选 AI 服务。</dd>
          </div>
          <div>
            <dt>主题综合</dt>
            <dd>当前主题的记录、主张与人工结论快照发送到所选 AI 服务。</dd>
          </div>
        </dl>
      </section>

      <div className="ai-settings-actions">
        <div aria-live="polite" role="status">
          {dirty ? <p className="ai-settings-dirty">有未保存更改。</p> : null}
          {status.message ? (
            <p className={`ai-settings-status is-${status.kind}`}>
              {status.message}
            </p>
          ) : null}
        </div>
        <div className="button-row">
          {dirty ? (
            <button
              className="button button-quiet"
              onClick={() => {
                setDraft(null);
                setStatus({ kind: "info", message: "已放弃未保存更改。" });
              }}
              type="button"
            >
              放弃更改
            </button>
          ) : null}
          <button className="button button-primary" onClick={save} type="button">
            <Save size={16} /> 保存配置
          </button>
        </div>
      </div>

      <section className="ai-settings-danger">
        <div>
          <h2>清除当前标签页配置</h2>
          <p>只清除这里保存的服务选择与凭据，不改变服务端配置、账户或订阅。</p>
        </div>
        {confirmClear ? (
          <div className="button-row">
            <button
              className="button button-quiet"
              onClick={() => setConfirmClear(false)}
              type="button"
            >
              取消
            </button>
            <button className="button button-danger" onClick={clear} type="button">
              确认清除
            </button>
          </div>
        ) : (
          <button
            className="button button-danger"
            disabled={!saved}
            onClick={() => setConfirmClear(true)}
            type="button"
          >
            <Trash2 size={16} /> 清除配置
          </button>
        )}
      </section>

      <p className="ai-settings-footnote">
        <Bot size={15} /> 保存不等于测试通过，测试也不等于已保存。
      </p>
    </div>
  );
}

export function AISettingsAccountLink(
  _props: { deploymentMode?: AIDeploymentMode } = {},
) {
  void _props;
  const { settings } = useSavedAISettings();
  return (
    <section className="account-ai-settings" aria-label="AI 配置">
      <div>
        <strong>AI 配置</strong>
        <span>
          {settings
            ? `${settings.defaultProcessing === "ai" ? aiServiceLabel(settings) : "仅本地处理"} · 当前浏览器标签页`
            : "尚未保存 · 本地处理可直接使用"}
        </span>
      </div>
      <a className="button button-quiet" href="/ai-settings">
        管理
      </a>
    </section>
  );
}
