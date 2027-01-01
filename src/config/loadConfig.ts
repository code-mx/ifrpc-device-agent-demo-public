import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import type { AiModelProvider, AiProtocol, AgentRuntimeKind, DemoConfig, DemoMode } from "../shared/types";
import { truthy } from "../shared/utils";

export const defaultConfig: DemoConfig = {
  mode: "mock",
  ifrpcMcpUrl: "http://127.0.0.1:8080/api/mcp",
  protocol: "mcp",
  runtime: "lite",
  profile: "operator",
  requireConfirmation: true,
  autoConfirm: false,
  scenario: "device-ops-realistic",
  ui: {
    theme: "industrial-dark",
    animateTopology: true,
    showProtocolInspector: true
  },
  model: {
    enabled: false,
    provider: "none",
    baseUrl: "http://127.0.0.1:11434",
    model: "qwen3:4b",
    timeoutMs: 30000,
    apiKeyRef: "AI_MODEL_API_KEY"
  }
};

export type DemoConfigOverride = Omit<Partial<DemoConfig>, "ui" | "model"> & {
  ui?: Partial<DemoConfig["ui"]>;
  model?: Partial<DemoConfig["model"]>;
};

export interface LoadConfigOptions {
  cwd?: string;
  configPath?: string;
  cli?: DemoConfigOverride & { protocol?: AiProtocol; runtime?: AgentRuntimeKind; mode?: DemoMode };
  webOverride?: DemoConfigOverride;
}

export function loadDemoConfig(options: LoadConfigOptions = {}): DemoConfig {
  const cwd = options.cwd ?? process.cwd();
  const candidate = options.configPath ?? firstExisting([
    path.join(cwd, "config", "demo.yaml"),
    path.join(cwd, "config", "demo.json")
  ]);
  const fileConfig = candidate ? readConfigFile(candidate) : {};
  const envConfig = envToConfig(process.env);
  return mergeConfig(defaultConfig, fileConfig, envConfig, options.webOverride ?? {}, options.cli ?? {});
}

export function mergeConfig(...parts: DemoConfigOverride[]): DemoConfig {
  const merged: DemoConfig = structuredClone(defaultConfig);
  for (const part of parts) {
    if (!part) continue;
    for (const [key, value] of Object.entries(part)) {
      if (value === undefined) continue;
      if (key === "ui" && value && typeof value === "object") {
        merged.ui = { ...merged.ui, ...dropUndefined(value as Record<string, unknown>) };
      } else if (key === "model" && value && typeof value === "object") {
        merged.model = { ...merged.model, ...dropUndefined(value as Record<string, unknown>) };
      } else {
        (merged as any)[key] = value;
      }
    }
  }
  return merged;
}

function dropUndefined<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>;
}

function readConfigFile(file: string): Partial<DemoConfig> {
  const text = fs.readFileSync(file, "utf8");
  if (file.endsWith(".yaml") || file.endsWith(".yml")) return yaml.load(text) as Partial<DemoConfig>;
  return JSON.parse(text) as Partial<DemoConfig>;
}

function firstExisting(files: string[]): string | undefined {
  return files.find((file) => fs.existsSync(file));
}

function envToConfig(env: NodeJS.ProcessEnv): Partial<DemoConfig> {
  const config: Partial<DemoConfig> = {};
  if (env.IFRPC_AGENT_MODE) config.mode = env.IFRPC_AGENT_MODE as DemoMode;
  if (env.IFRPC_MCP_URL) config.ifrpcMcpUrl = env.IFRPC_MCP_URL;
  if (env.AI_PROTOCOL) config.protocol = env.AI_PROTOCOL as AiProtocol;
  if (env.AGENT_RUNTIME) config.runtime = env.AGENT_RUNTIME as AgentRuntimeKind;
  if (env.DEMO_PROFILE) config.profile = env.DEMO_PROFILE;
  if (env.DEMO_REQUIRE_CONFIRMATION) config.requireConfirmation = truthy(env.DEMO_REQUIRE_CONFIRMATION);
  if (env.DEMO_AUTO_CONFIRM) config.autoConfirm = truthy(env.DEMO_AUTO_CONFIRM);
  const model: Partial<DemoConfig["model"]> = {};
  if (env.AI_MODEL_ENABLED) model.enabled = truthy(env.AI_MODEL_ENABLED);
  if (env.AI_MODEL_PROVIDER) model.provider = env.AI_MODEL_PROVIDER as AiModelProvider;
  if (env.AI_MODEL_BASE_URL) model.baseUrl = env.AI_MODEL_BASE_URL;
  if (env.AI_MODEL_NAME) model.model = env.AI_MODEL_NAME;
  if (env.AI_MODEL_TIMEOUT_MS) model.timeoutMs = Number(env.AI_MODEL_TIMEOUT_MS);
  if (env.AI_MODEL_API_KEY) model.apiKey = env.AI_MODEL_API_KEY;
  if (env.AI_MODEL_API_KEY_REF) model.apiKeyRef = env.AI_MODEL_API_KEY_REF;
  if (env.OPENAI_API_KEY && !model.apiKey) model.apiKey = env.OPENAI_API_KEY;
  if (env.OPENAI_BASE_URL && !env.AI_MODEL_BASE_URL) { model.provider = "openai"; model.baseUrl = env.OPENAI_BASE_URL; }
  if (env.OPENAI_MODEL && !env.AI_MODEL_NAME) { model.provider = "openai"; model.model = env.OPENAI_MODEL; }
  if (env.ANTHROPIC_API_KEY && !model.apiKey) model.apiKey = env.ANTHROPIC_API_KEY;
  if (env.ANTHROPIC_BASE_URL && !env.AI_MODEL_BASE_URL) { model.provider = "anthropic"; model.baseUrl = env.ANTHROPIC_BASE_URL; }
  if (env.ANTHROPIC_MODEL && !env.AI_MODEL_NAME) { model.provider = "anthropic"; model.model = env.ANTHROPIC_MODEL; }
  if (env.OLLAMA_BASE_URL) {
    model.provider = "ollama";
    model.baseUrl = env.OLLAMA_BASE_URL;
  }
  if (env.OLLAMA_MODEL) {
    model.provider = "ollama";
    model.model = env.OLLAMA_MODEL;
  }
  if (Object.keys(model).length > 0) config.model = model as DemoConfig["model"];
  return config;
}
