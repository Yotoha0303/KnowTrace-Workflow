import { AISettingsPanel } from "@/components/ai-settings-panel";
import { getAIDeploymentMode } from "@/server/ai/deployment-mode";

export const metadata = { title: "AI 配置" };

export default function AISettingsPage() {
  return (
    <div className="page-shell ai-settings-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">工具与设置</p>
          <h1>AI 配置</h1>
          <p className="page-intro">
            统一设置 AI 服务、默认处理方式与凭据保存范围。普通记录和整理页面不再重复填写供应商配置。
          </p>
        </div>
      </header>
      <AISettingsPanel deploymentMode={getAIDeploymentMode()} />
    </div>
  );
}
