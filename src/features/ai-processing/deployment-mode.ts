export type AIDeploymentMode = "cloud" | "local";
export type AIConfigurationMode = AIDeploymentMode;

export const CC_SWITCH_CONNECTION_MODES = [
  "ccswitch",
  "ccswitch_auto",
  "ccswitch_codex_oauth",
] as const;

export function isCCSwitchConnectionMode(mode: string | undefined): boolean {
  return CC_SWITCH_CONNECTION_MODES.some((candidate) => candidate === mode);
}

/**
 * Deployment capability is a server decision, not a browser preference.
 * Explicit configuration wins. Vercel is always cloud unless an operator
 * deliberately overrides it; other runtimes default to local so the open
 * source Docker/development deployment can use CC-Switch. An invalid
 * explicit value fails closed to cloud, which disables local-only routes.
 */
export function resolveAIDeploymentMode(
  env: Readonly<Record<string, string | undefined>>,
): AIDeploymentMode {
  const explicit = env.KNOWTRACE_DEPLOYMENT_MODE?.trim().toLowerCase();
  if (explicit === "cloud" || explicit === "local") return explicit;
  if (explicit) return "cloud";
  if (env.VERCEL === "1" || env.VERCEL?.toLowerCase() === "true" || env.VERCEL_ENV) {
    return "cloud";
  }
  return "local";
}

export function effectiveAIConfigurationMode(
  deploymentMode: AIDeploymentMode,
  configuredMode: AIConfigurationMode,
): AIConfigurationMode {
  return deploymentMode === "cloud" ? "cloud" : configuredMode;
}
