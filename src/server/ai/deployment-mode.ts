import "server-only";

import {
  isCCSwitchConnectionMode,
  resolveAIDeploymentMode,
  type AIDeploymentMode,
} from "@/features/ai-processing/deployment-mode";
import type { AIConnectionInput } from "@/features/ai-processing/schema";
import { AppError } from "@/shared/errors/app-error";

export function getAIDeploymentMode(): AIDeploymentMode {
  return resolveAIDeploymentMode(process.env);
}

export function assertCCSwitchAllowed(
  deploymentMode: AIDeploymentMode = getAIDeploymentMode(),
) {
  if (deploymentMode === "cloud") {
    throw new AppError(
      "AI_CC_SWITCH_CLOUD_FORBIDDEN",
      "CC-Switch 仅供本地部署使用，云端模式已拒绝该请求。请在 AI 配置中改选云端直连预设或自定义 API。",
    );
  }
}

export function assertAIConnectionAllowedForDeployment(
  connection: AIConnectionInput | undefined,
  deploymentMode: AIDeploymentMode = getAIDeploymentMode(),
) {
  if (isCCSwitchConnectionMode(connection?.mode)) {
    assertCCSwitchAllowed(deploymentMode);
  }
}
