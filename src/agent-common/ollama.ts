import type { DemoConfig, JsonObject } from "../shared/types";

export interface OllamaModelInfo {
  name: string;
  model?: string;
  capabilities?: string[];
  details?: JsonObject;
}

export interface OllamaProbeResult {
  ok: boolean;
  baseUrl: string;
  selectedModel: string;
  modelsAvailable: string[];
  error?: string;
}

export interface OllamaGenerateOptions {
  baseUrl: string;
  model: string;
  prompt: string;
  timeoutMs?: number;
}

export interface OllamaGenerateResult {
  model: string;
  response: string;
  totalDurationMs?: number;
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function listOllamaModels(baseUrl: string, timeoutMs = 5000): Promise<OllamaModelInfo[]> {
  const response = await fetchWithTimeout(`${trimSlash(baseUrl)}/api/tags`, { method: "GET" }, timeoutMs);
  if (!response.ok) throw new Error(`Ollama /api/tags failed: HTTP ${response.status}`);
  const body = await response.json() as { models?: OllamaModelInfo[] };
  return body.models ?? [];
}

export async function probeOllama(baseUrl: string, requestedModel: string, timeoutMs = 5000): Promise<OllamaProbeResult> {
  try {
    const models = await listOllamaModels(baseUrl, timeoutMs);
    const names = models.map((item) => item.name || item.model).filter(Boolean) as string[];
    const selected = names.includes(requestedModel) ? requestedModel : names[0] ?? requestedModel;
    return { ok: names.length > 0, baseUrl, selectedModel: selected, modelsAvailable: names };
  } catch (error) {
    return {
      ok: false,
      baseUrl,
      selectedModel: requestedModel,
      modelsAvailable: [],
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

export async function askOllama(options: OllamaGenerateOptions): Promise<OllamaGenerateResult> {
  const response = await fetchWithTimeout(
    `${trimSlash(options.baseUrl)}/api/generate`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: options.model,
        prompt: options.prompt,
        stream: false
      })
    },
    options.timeoutMs ?? 30000
  );
  if (!response.ok) throw new Error(`Ollama /api/generate failed: HTTP ${response.status}`);
  const body = await response.json() as { model?: string; response?: string; total_duration?: number };
  return {
    model: body.model ?? options.model,
    response: body.response ?? "",
    totalDurationMs: body.total_duration ? Math.round(body.total_duration / 1_000_000) : undefined
  };
}

export function isOllamaEnabled(config?: DemoConfig["model"]): config is DemoConfig["model"] {
  return Boolean(config?.enabled && config.provider === "ollama" && config.baseUrl && config.model);
}
