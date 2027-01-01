import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { motion } from "framer-motion";
import ReactECharts from "echarts-for-react";
import ReactFlow, { Background, Controls, Edge, Node } from "reactflow";
import "reactflow/dist/style.css";
import { Activity, AlertTriangle, Bot, CheckCircle2, Cpu, FileText, Gauge, MessageSquare, Network, Play, RadioTower, RotateCcw, Save, Send, Settings, ShieldAlert, Workflow } from "lucide-react";
import { createMcpClient } from "../mcp/client";
import { convertAllProtocols, type ProtocolBundle } from "../protocols/adapters";
import { runScenarioWithRuntime } from "../agent-common/runtimeFactory";
import type { AgentEvent, AgentManifest, AgentRuntimeKind, AiProtocol, AiModelProvider, DemoConfig, DemoMode, WorkflowResult } from "../shared/types";
import "./styles.css";

const protocolLabels: Record<AiProtocol, string> = {
  mcp: "MCP",
  "openai-tools": "OpenAI \u5de5\u5177\u8c03\u7528",
  "anthropic-tools": "Anthropic \u5de5\u5177\u8c03\u7528",
  "gemini-functions": "Gemini \u51fd\u6570\u8c03\u7528",
  "langchain-tools": "LangGraph \u5de5\u5177"
};

type ChatMessage = {
  id: string;
  role: "user" | "agent" | "system";
  text: string;
  data?: unknown;
  streaming?: boolean;
};

type ToolPlanStep = {
  tool: string;
  arguments?: Record<string, unknown>;
  purpose?: string;
};

type ToolPlan = {
  answer_mode?: string;
  steps: ToolPlanStep[];
  note?: string;
};


function envMode(): DemoMode {
  const raw = (import.meta.env.VITE_IFRPC_AGENT_MODE ?? "mock").toString().toLowerCase();
  return raw === "live" ? "live" : "mock";
}

function envEndpoint(): string {
  return (import.meta.env.VITE_IFRPC_MCP_URL ?? "/api/mcp").toString();
}

type BrowserModelConfig = DemoConfig["model"];

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

function envAgentModelConfig(): BrowserModelConfig {
  const provider = (import.meta.env.VITE_AI_MODEL_PROVIDER
    ?? (import.meta.env.VITE_OLLAMA_MODEL || import.meta.env.VITE_OLLAMA_BASE_URL ? "ollama" : "ollama")) as AiModelProvider;
  const baseUrl = trimTrailingSlash((import.meta.env.VITE_AI_MODEL_BASE_URL
    ?? import.meta.env.VITE_OLLAMA_BASE_URL
    ?? "/api/ollama").toString());
  const model = (import.meta.env.VITE_AI_MODEL_NAME
    ?? import.meta.env.VITE_OLLAMA_MODEL
    ?? "qwen3:4b").toString();
  const enabledRaw = (import.meta.env.VITE_AI_MODEL_ENABLED ?? "true").toString().toLowerCase();
  return {
    enabled: !["0", "false", "no", "off"].includes(enabledRaw),
    provider,
    baseUrl,
    model,
    timeoutMs: Number(import.meta.env.VITE_AI_MODEL_TIMEOUT_MS ?? 60000),
    apiKey: import.meta.env.VITE_AI_MODEL_API_KEY?.toString(),
    apiKeyRef: import.meta.env.VITE_AI_MODEL_API_KEY_REF?.toString()
  };
}


const MODEL_CONFIG_STORAGE_KEY = "ifrpc-device-agent-demo.agentModel";

const modelProviders: AiModelProvider[] = [
  "ollama",
  "openai",
  "openai-compatible",
  "anthropic",
  "anthropic-compatible",
  "gemini",
  "gemini-compatible",
  "none"
];

function normalizeModelConfig(value: Partial<BrowserModelConfig>): BrowserModelConfig {
  const base = envAgentModelConfig();
  return {
    ...base,
    ...value,
    enabled: Boolean(value.enabled ?? base.enabled),
    provider: (value.provider ?? base.provider) as AiModelProvider,
    baseUrl: trimTrailingSlash(String(value.baseUrl ?? base.baseUrl ?? "")),
    model: String(value.model ?? base.model ?? ""),
    timeoutMs: Number(value.timeoutMs ?? base.timeoutMs ?? 60000),
    apiKey: value.apiKey ? String(value.apiKey) : undefined,
    apiKeyRef: value.apiKeyRef ? String(value.apiKeyRef) : undefined
  };
}

function loadAgentModelConfig(): BrowserModelConfig {
  const envConfig = envAgentModelConfig();
  if (typeof window === "undefined") return envConfig;
  try {
    const saved = window.localStorage.getItem(MODEL_CONFIG_STORAGE_KEY);
    if (!saved) return envConfig;
    return normalizeModelConfig({ ...envConfig, ...JSON.parse(saved) });
  } catch {
    return envConfig;
  }
}

function saveAgentModelConfig(config: BrowserModelConfig): BrowserModelConfig {
  const normalized = normalizeModelConfig(config);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(MODEL_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
  }
  return normalized;
}

function resetAgentModelConfig(): BrowserModelConfig {
  if (typeof window !== "undefined") window.localStorage.removeItem(MODEL_CONFIG_STORAGE_KEY);
  return envAgentModelConfig();
}

function providerLabel(provider: AiModelProvider): string {
  const labels: Record<AiModelProvider, string> = {
    none: "\u7981\u7528",
    ollama: "Ollama",
    openai: "OpenAI",
    "openai-compatible": "OpenAI \u517c\u5bb9",
    anthropic: "Anthropic Claude",
    "anthropic-compatible": "Anthropic \u517c\u5bb9",
    gemini: "Gemini",
    "gemini-compatible": "Gemini \u517c\u5bb9"
  };
  return labels[provider] ?? provider;
}

export function App() {
  const [mode, setMode] = useState<DemoMode>(envMode());
  const [endpoint, setEndpoint] = useState(envEndpoint());
  const client = useMemo(() => createMcpClient(mode, endpoint), [mode, endpoint]);
  const [runtime, setRuntime] = useState<AgentRuntimeKind>((import.meta.env.VITE_AGENT_RUNTIME ?? "lite") as AgentRuntimeKind);
  const [protocol, setProtocol] = useState<AiProtocol>((import.meta.env.VITE_AI_PROTOCOL ?? "mcp") as AiProtocol);
  const [manifest, setManifest] = useState<AgentManifest | null>(null);
  const [bundles, setBundles] = useState<Record<AiProtocol, ProtocolBundle> | null>(null);
  const [result, setResult] = useState<WorkflowResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState("帮我查看上海东区产线 3 的异常范围");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  const [agentModel, setAgentModel] = useState<BrowserModelConfig>(() => loadAgentModelConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: "chat-welcome",
      role: "agent",
      text: "你好，我是 ifrpc 运维 Agent。可以和我对话查询工具目录、按 selector 查对象、诊断根因、生成 dry-run 计划、确认执行修复或生成审计报告。"
    }
  ]);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    client.getAgentManifest().then((value) => {
      if (cancelled) return;
      setManifest(value);
      setBundles(convertAllProtocols(value));
    }).catch((err) => {
      if (cancelled) return;
      setManifest(null);
      setBundles(null);
      setError(err instanceof Error ? err.message : String(err));
    });
    return () => { cancelled = true; };
  }, [client]);

  async function run(autoConfirm: boolean) {
    setRunning(true);
    setError(null);
    try {
      const runResult = await runScenarioWithRuntime({ runtime, protocol, client, autoConfirm });
      setResult(runResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  }

  async function chat(text = chatInput) {
    const question = text.trim();
    if (!question || chatBusy) return;
    setChatOpen(true);
    setChatBusy(true);
    setChatInput("");
    const userMessage: ChatMessage = { id: `user-${Date.now()}`, role: "user", text: question };
    const agentMessageId = `agent-${Date.now()}`;
    const thinkingMessage: ChatMessage = {
      id: agentMessageId,
      role: "agent",
      text: "\u6b63\u5728\u601d\u8003\uff0c\u6b63\u5728\u9009\u62e9 ifrpc MCP \u5de5\u5177\u5e76\u8bfb\u53d6\u4e0a\u4e0b\u6587",
      streaming: true
    };
    setChatMessages((items) => [...items, userMessage, thinkingMessage]);
    try {
      await handleAgentChatWithModel(question, agentMessageId);
    } catch (err) {
      await streamAgentMessage(agentMessageId, "\u8c03\u7528\u5931\u8d25\uff1a" + (err instanceof Error ? err.message : String(err)));
    } finally {
      setChatBusy(false);
    }
  }

  async function streamAgentMessage(id: string, finalText: string, data?: unknown): Promise<void> {
    setChatMessages((items) => items.map((item) => item.id === id ? { ...item, text: "", data: undefined, streaming: true } : item));
    for (let i = 0; i < finalText.length; i += 3) {
      const chunk = finalText.slice(0, i + 3);
      setChatMessages((items) => items.map((item) => item.id === id ? { ...item, text: chunk, streaming: true } : item));
      await new Promise((resolve) => setTimeout(resolve, 18));
    }
    setChatMessages((items) => items.map((item) => item.id === id ? { ...item, text: finalText, data, streaming: false } : item));
  }

  function updateAgentMessage(id: string, text: string, data?: unknown, streaming = true): void {
    setChatMessages((items) => items.map((item) => item.id === id ? { ...item, text, data, streaming } : item));
  }

  async function handleAgentChatWithModel(question: string, messageId: string): Promise<void> {
    updateAgentMessage(messageId, "\u6b63\u5728\u4f7f\u7528\u6a21\u578b " + providerLabel(agentModel.provider) + " / " + agentModel.model + " \u8bfb\u53d6 ifrpc Agent Manifest...");
    const currentManifest = manifest ?? await client.getAgentManifest();
    const plan = await askModelForPlan(question, currentManifest);
    const allowed = new Set(currentManifest.tools.map((tool) => tool.name));
    const steps = plan.steps.filter((step) => allowed.has(step.tool)).slice(0, 6);
    if (!steps.length) throw new Error("\u6a21\u578b\u6ca1\u6709\u9009\u62e9\u53ef\u8c03\u7528\u7684 ifrpc \u5de5\u5177\uff1b\u8bf7\u786e\u8ba4 Manifest \u4e2d\u5b58\u5728\u5339\u914d\u5de5\u5177\u3002");

    const toolResults: Array<{ tool: string; purpose?: string; arguments: Record<string, unknown>; result: unknown }> = [];
    for (const [index, step] of steps.entries()) {
      const args = (step.arguments ?? {}) as Record<string, unknown>;
      updateAgentMessage(messageId, "\u8ba1\u5212\u8c03\u7528 " + steps.length + " \u4e2a\u5de5\u5177\uff0c\u6b63\u5728\u6267\u884c\u7b2c " + (index + 1) + " \u4e2a\uff1a" + step.tool + "\n" + (step.purpose ?? ""));
      const result = await client.callTool(step.tool, args);
      toolResults.push({ tool: step.tool, purpose: step.purpose, arguments: args, result: result.structuredContent ?? result.error ?? result.content });
    }

    updateAgentMessage(messageId, "\u5de5\u5177\u8c03\u7528\u5b8c\u6210\uff0c\u6b63\u5728\u6c47\u603b\u8bc1\u636e\u5e76\u751f\u6210\u56de\u7b54...", toolResults);
    await streamModelFinalAnswer(messageId, question, toolResults);
  }

  async function askModelForPlan(question: string, currentManifest: AgentManifest): Promise<ToolPlan> {
    ensureModelEnabled();
    const tools = currentManifest.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      group: tool.group,
      risk: tool.risk?.level,
      confirm_required: tool.agent?.confirm_required,
      inputSchema: tool.inputSchema
    }));
    const systemPrompt = [
      "\u4f60\u662f ifrpc \u667a\u80fd\u8fd0\u7ef4 Agent \u7684\u5de5\u5177\u89c4\u5212\u5668\u3002",
      "\u53ea\u80fd\u8f93\u51fa JSON\uff0c\u4e0d\u8981\u8f93\u51fa Markdown \u6216\u89e3\u91ca\u6027\u6587\u5b57\u3002",
      "\u8bf7\u4ece tools \u4e2d\u9009\u62e9 1 \u5230 4 \u4e2a\u6700\u76f8\u5173\u7684\u5de5\u5177\u3002",
      "\u9ad8\u98ce\u9669\u52a8\u4f5c\u4f18\u5148\u4f7f\u7528 dry_run=true\uff1b\u7528\u6237\u660e\u786e\u786e\u8ba4\u540e\u624d\u4f7f\u7528 confirmed=true \u4e0e dry_run=false\u3002",
      "JSON \u683c\u5f0f\uff1a{\"steps\":[{\"tool\":\"\u5de5\u5177\u540d\",\"arguments\":{},\"purpose\":\"\u8c03\u7528\u76ee\u7684\"}],\"note\":\"\u7b80\u8981\u8bf4\u660e\"}"
    ].join("\n");
    const userContent = JSON.stringify({ question, tools }, null, 2);
    const content = await chatCompletionText({ systemPrompt, userContent, json: true, stream: false });
    const parsed = JSON.parse(extractJsonObject(stripThinking(content))) as Partial<ToolPlan>;
    return { steps: Array.isArray(parsed.steps) ? parsed.steps : [], note: parsed.note, answer_mode: parsed.answer_mode };
  }

  async function streamModelFinalAnswer(messageId: string, question: string, toolResults: unknown): Promise<void> {
    ensureModelEnabled();
    const systemPrompt = "\u4f60\u662f ifrpc \u667a\u80fd\u8fd0\u7ef4 Agent\u3002\u8bf7\u6839\u636e\u7528\u6237\u95ee\u9898\u548c MCP \u5de5\u5177\u8c03\u7528\u7ed3\u679c\uff0c\u7528\u4e2d\u6587\u7ed9\u51fa\u7b80\u6d01\u3001\u53ef\u6267\u884c\u3001\u5305\u542b\u8bc1\u636e\u7684\u56de\u7b54\uff1b\u5982\u679c\u6d89\u53ca\u9ad8\u98ce\u9669\u64cd\u4f5c\uff0c\u8bf7\u8bf4\u660e dry-run\u3001confirmed \u548c\u5ba1\u8ba1\u72b6\u6001\u3002";
    const userContent = JSON.stringify({ question, toolResults }, null, 2);
    let text = "";
    await chatCompletionStream({ systemPrompt, userContent, json: false }, (chunk) => {
      text += chunk;
      updateAgentMessage(messageId, stripThinking(text), toolResults, true);
    });
    updateAgentMessage(messageId, stripThinking(text || "\u5927\u6a21\u578b\u672a\u8fd4\u56de\u6587\u672c\u3002"), toolResults, false);
  }

  function ensureModelEnabled(): void {
    if (!agentModel.enabled || agentModel.provider === "none") {
      throw new Error("\u7edf\u4e00 Agent \u6a21\u578b\u914d\u7f6e\u672a\u542f\u7528\uff1a\u8bf7\u901a\u8fc7 VITE_AI_MODEL_PROVIDER / VITE_AI_MODEL_BASE_URL / VITE_AI_MODEL_NAME \u914d\u7f6e\u6a21\u578b\u3002");
    }
    if (!agentModel.baseUrl || !agentModel.model) {
      throw new Error("\u7edf\u4e00 Agent \u6a21\u578b\u914d\u7f6e\u4e0d\u5b8c\u6574\uff1a\u7f3a\u5c11 baseUrl \u6216 model\u3002");
    }
  }

  function authHeaders(): Record<string, string> {
    if (!agentModel.apiKey) return {};
    if (agentModel.provider === "anthropic" || agentModel.provider === "anthropic-compatible") {
      return { "x-api-key": agentModel.apiKey, "anthropic-version": "2023-06-01" };
    }
    return { authorization: `Bearer ${agentModel.apiKey}` };
  }

  function endpointFor(provider: AiModelProvider, kind: "ollama-chat" | "openai-chat" | "anthropic-messages"): string {
    const base = trimTrailingSlash(agentModel.baseUrl);
    if (kind === "ollama-chat") return base.endsWith("/api") || base.includes("/api/ollama") ? `${base}/chat` : `${base}/api/chat`;
    if (kind === "openai-chat") return base.endsWith("/v1") ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
    return base.endsWith("/v1") ? `${base}/messages` : `${base}/v1/messages`;
  }

  async function chatCompletionText(options: { systemPrompt: string; userContent: string; json: boolean; stream: false }): Promise<string> {
    const provider = agentModel.provider;
    if (provider === "ollama") {
      const response = await fetch(endpointFor(provider, "ollama-chat"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: agentModel.model,
          stream: false,
          format: options.json ? "json" : undefined,
          messages: [{ role: "system", content: options.systemPrompt }, { role: "user", content: options.userContent }]
        })
      });
      if (!response.ok) throw new Error(`Ollama planner HTTP ${response.status}: ${await response.text()}`);
      const body = await response.json() as { message?: { content?: string }; response?: string };
      return body.message?.content ?? body.response ?? "";
    }
    if (provider === "openai" || provider === "openai-compatible" || provider === "gemini" || provider === "gemini-compatible") {
      const response = await fetch(endpointFor(provider, "openai-chat"), {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          model: agentModel.model,
          stream: false,
          response_format: options.json ? { type: "json_object" } : undefined,
          messages: [{ role: "system", content: options.systemPrompt }, { role: "user", content: options.userContent }]
        })
      });
      if (!response.ok) throw new Error(`${providerLabel(provider)} planner HTTP ${response.status}: ${await response.text()}`);
      const body = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
      return body.choices?.[0]?.message?.content ?? "";
    }
    if (provider === "anthropic" || provider === "anthropic-compatible") {
      const response = await fetch(endpointFor(provider, "anthropic-messages"), {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          model: agentModel.model,
          max_tokens: 1200,
          stream: false,
          system: options.systemPrompt,
          messages: [{ role: "user", content: options.userContent }]
        })
      });
      if (!response.ok) throw new Error(`${providerLabel(provider)} planner HTTP ${response.status}: ${await response.text()}`);
      const body = await response.json() as { content?: Array<{ type?: string; text?: string }> };
      return body.content?.map((item) => item.text ?? "").join("") ?? "";
    }
    throw new Error("??????????" + provider);
  }

  async function chatCompletionStream(options: { systemPrompt: string; userContent: string; json: boolean }, onChunk: (chunk: string) => void): Promise<void> {
    const provider = agentModel.provider;
    if (provider === "ollama") {
      const response = await fetch(endpointFor(provider, "ollama-chat"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: agentModel.model, stream: true, messages: [{ role: "system", content: options.systemPrompt }, { role: "user", content: options.userContent }] })
      });
      if (!response.ok || !response.body) throw new Error(`Ollama answer HTTP ${response.status}: ${await response.text()}`);
      await readNdjsonStream(response, (event: { message?: { content?: string }; response?: string }) => onChunk(event.message?.content ?? event.response ?? ""));
      return;
    }
    if (provider === "openai" || provider === "openai-compatible" || provider === "gemini" || provider === "gemini-compatible") {
      const response = await fetch(endpointFor(provider, "openai-chat"), {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders() },
        body: JSON.stringify({ model: agentModel.model, stream: true, messages: [{ role: "system", content: options.systemPrompt }, { role: "user", content: options.userContent }] })
      });
      if (!response.ok || !response.body) throw new Error(`${providerLabel(provider)} answer HTTP ${response.status}: ${await response.text()}`);
      await readSseStream(response, (event) => onChunk(event.choices?.[0]?.delta?.content ?? ""));
      return;
    }
    if (provider === "anthropic" || provider === "anthropic-compatible") {
      const response = await fetch(endpointFor(provider, "anthropic-messages"), {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders() },
        body: JSON.stringify({ model: agentModel.model, max_tokens: 2000, stream: true, system: options.systemPrompt, messages: [{ role: "user", content: options.userContent }] })
      });
      if (!response.ok || !response.body) throw new Error(`${providerLabel(provider)} answer HTTP ${response.status}: ${await response.text()}`);
      await readSseStream(response, (event) => onChunk(event.delta?.text ?? event.content_block?.text ?? ""));
      return;
    }
    throw new Error("??????????" + provider);
  }

  async function readNdjsonStream(response: Response, onEvent: (event: any) => void): Promise<void> {
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) if (line.trim()) onEvent(JSON.parse(line));
    }
    if (buffer.trim()) onEvent(JSON.parse(buffer));
  }

  async function readSseStream(response: Response, onEvent: (event: any) => void): Promise<void> {
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        for (const rawLine of frame.split("\n")) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (!data || data === "[DONE]") continue;
          onEvent(JSON.parse(data));
        }
      }
    }
  }

  function extractJsonObject(text: string): string {
    const trimmed = text.trim();
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) return trimmed;
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
    throw new Error("??????? JSON?" + trimmed.slice(0, 200));
  }

  function stripThinking(text: string): string {
    return text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  }

  async function handleAgentChat(question: string): Promise<Omit<ChatMessage, "id" | "role">> {
    const lower = question.toLowerCase();
    if (lower.includes("manifest") || question.includes("??") || question.includes("??")) {
      const value = await client.getAgentManifest();
      return {
        text: "?? ifrpc Agent Gateway ?? " + value.tools.length + " ????" + value.groups.length + " ????" + value.resources.length + " ? resources?" + value.prompts.length + " ? prompts????????? dry-run ? confirmed=true?",
        data: value.tools.slice(0, 8).map((tool) => ({ name: tool.name, group: tool.group, risk: tool.risk?.level }))
      };
    }
    if (question.includes("??") || question.includes("??") || question.includes("??")) {
      const orders = await client.callTool("production.orders.query", { line: "line-3" });
      if (question.includes("??") || question.includes("??") || question.includes("??")) {
        const confirmed = question.includes("??") || question.includes("??");
        const plan = await client.callTool("production.order.expedite", { order_id: "MO-20260706-3108", dry_run: !confirmed, confirmed });
        return {
          text: confirmed ? "?????????????? MES ??????" : "?????????????????? dry-run ??????? MES ???????? confirmed=true?",
          data: { orders, plan }
        };
      }
      return { text: "????????? 3 ???????????????????????????", data: { orders } };
    }
    if (question.includes("??") || question.includes("??") || question.includes("??")) {
      const parts = await client.callTool("inventory.parts.query", { keyword: question.includes("???") ? "???" : "??" });
      if (question.includes("??") || question.includes("??") || question.includes("??")) {
        const confirmed = question.includes("??") || question.includes("??");
        const reservation = await client.callTool("inventory.parts.reserve", { sku: "SP-GW-MQTT-01", quantity: 1, dry_run: !confirmed, confirmed });
        return { text: confirmed ? "??????????????????????? reservation?" : "??????????????? dry-run ??????????? confirmed=true?", data: { parts, reservation } };
      }
      return { text: "??? MRO ????????????????????????????", data: { parts } };
    }
    if (question.includes("??") || question.includes("??") || question.includes("???")) {
      const workOrders = await client.callTool("maintenance.work_orders.query", { status: "open" });
      if (question.includes("??") || question.includes("??") || question.includes("??")) {
        const confirmed = question.includes("??") || question.includes("??");
        const dispatch = await client.callTool("maintenance.work_order.dispatch", { work_order_id: "WO-20260706-8842", assignee: "????????? A", dry_run: !confirmed, confirmed });
        return { text: confirmed ? "???????????????????????????? A?" : "???????????????? dry-run ????????? confirmed=true?", data: { workOrders, dispatch } };
      }
      return { text: "????????????????????????????????", data: { workOrders } };
    }
    if (question.includes("??") || question.includes("??") || question.includes("??")) {
      const patch = await client.callTool("devices.apply_config_patch", { device_id: "gateway-east-01", patch: { mqtt_keepalive_sec: 45, session_expire_sec: 120 }, confirmed: true });
      const session = await client.callTool("devices.restart_session", { device_id: "gateway-east-01", confirmed: true });
      const traffic = await client.callTool("monitor.service_group.switch_traffic", { service_group: "device-ingest-east", target_pod: "pod-ingest-east-b", percent: 35, confirmed: true });
      await run(true);
      return { text: "??????????????? session ??????????????????????????????", data: { patch, session, traffic } };
    }
    if (question.includes("dry") || question.includes("??") || question.includes("??")) {
      const configPlan = await client.callTool("devices.apply_config_patch", { device_id: "gateway-east-01", patch: { mqtt_keepalive_sec: 45, session_expire_sec: 120 }, dry_run: true });
      const restartPlan = await client.callTool("devices.restart_session", { device_id: "gateway-east-01", dry_run: true });
      const trafficPlan = await client.callTool("monitor.service_group.switch_traffic", { service_group: "device-ingest-east", target_pod: "pod-ingest-east-b", percent: 35, dry_run: true });
      return { text: "??? dry-run ??????????session ???35% ???????????? confirmed=true?", data: { configPlan, restartPlan, trafficPlan } };
    }
    if (question.includes("??") || question.includes("??") || question.includes("??")) {
      const ticket = await client.callTool("tickets.create", { title: "?????? 3 ??????", severity: "P2", summary: "???? Agent Chat ??" });
      const report = await client.callTool("reports.generate_incident_report", { ticket_id: "INC-CHAT-DEMO", format: "markdown" });
      return { text: "?????????????????????? ifrpc tool call?confirmed ???????????????", data: { ticket, report } };
    }
    if (question.includes("??") || question.includes("??") || question.includes("???")) {
      const metrics = await client.callTool("monitor.metrics.query", { target: "device-ingest-east", window: "15m" });
      const status = await client.callTool("devices.get_status", { device_ids: ["gateway-east-01", "plc-line-3", "sensor-line3-17"] });
      const finding = await client.callTool("devices.diagnose", { device_ids: ["gateway-east-01", "plc-line-3"], include_evidence: true });
      return { text: "???????????? gateway-east-01 ? plc-line-3?????? hash ???MQTT session churn ???????????????", data: { metrics, status, finding } };
    }
    const selector = "site=shanghai-east,line=line-3";
    const objects = await client.callTool("monitor.objects.query", { labelSelector: selector });
    const devices = await client.callTool("devices.query", { labelSelector: selector });
    return { text: "?? selector `" + selector + "` ??????????????????????????? dry-run ?????????????????????", data: { objects, devices } };
  }

  useEffect(() => { void run(false); /* 棣栧睆鑷姩璺戝埌纭鐐?*/ }, []);

  const events = result?.events ?? [];
  const calls = result?.toolCalls ?? [];
  const activePhase = events.at(-1)?.phase ?? "discover";
  const recovered = Boolean(calls.find((call) => call.confirmed && call.result_code === "ok"));
  const nativeSourceCount = manifest?.tools.filter((tool) => tool.metadata?.["source.runtime"] || tool.metadata?.["source.node"]).length ?? 0;

  return (
    <div className="app-shell">
      <div className="ambient ambient-a" />
      <div className="ambient ambient-b" />
      <header className="hero glass-card">
        <div>
          <div className="eyebrow"><Bot size={16} />{"ifrpc Agent \u7f51\u5173 / MCP \u6f14\u793a"}</div>
          <h1>多协议设备运维 Agent 控制台</h1>
          <p>上海东区产线 3 采集延迟异常：Agent 自动发现真实 ifrpc C++/C 服务函数，使用 selector、dry-run、人工确认和审计报告完成闭环。Compose 模式默认 live 连接 native `/api/mcp`，mock 仅作为离线回放 fallback。</p>
          {error ? <div className="success-banner" style={{ marginTop: 14, color: "#ffd8a0", borderColor: "rgba(255,184,77,.28)", background: "rgba(255,184,77,.08)" }}><AlertTriangle size={18} /> {error}</div> : null}
        </div>
        <div className="control-cluster">
          <label>{"\u8fd0\u884c\u6a21\u5f0f"}
            <select value={mode} onChange={(e) => setMode(e.target.value as DemoMode)}>
              <option value="live">{"\u5b9e\u65f6 ifrpc"}</option>
              <option value="mock">{"\u79bb\u7ebf\u56de\u653e"}</option>
            </select>
          </label>
          <label>{"Agent \u8fd0\u884c\u65f6"}
            <select value={runtime} onChange={(e) => setRuntime(e.target.value as AgentRuntimeKind)}>
              <option value="lite">{"\u8f7b\u91cf\u8fd0\u884c\u65f6"}</option>
              <option value="langgraph">{"LangGraph.js \u6846\u67b6"}</option>
            </select>
          </label>
          <label>{"AI \u534f\u8bae"}
            <select value={protocol} onChange={(e) => setProtocol(e.target.value as AiProtocol)}>
              {Object.keys(protocolLabels).map((item) => <option key={item} value={item}>{protocolLabels[item as AiProtocol]}</option>)}
            </select>
          </label>
          <label>{"MCP \u5165\u53e3\u5730\u5740"}
            <input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} style={{ border: "1px solid rgba(67,230,255,.22)", borderRadius: 14, color: "#eff8ff", background: "rgba(3,8,20,.7)", padding: "10px 12px" }} />
          </label>
          <button className="secondary model-settings-entry" type="button" onClick={() => setSettingsOpen(true)}><Settings size={16} />{"\u6a21\u578b\u8bbe\u7f6e"}</button>
          <button className="primary" onClick={() => run(false)} disabled={running}><Play size={16} /> {"\u56de\u653e\u5230\u786e\u8ba4\u70b9"}</button>
          <button className="danger" onClick={() => run(true)} disabled={running}><ShieldAlert size={16} /> {"\u786e\u8ba4\u5e76\u6267\u884c"}</button>
        </div>
      </header>

      <main className="dashboard-grid">
        <ScenarioTimeline events={events} activePhase={activePhase} />
        <DeviceTopology recovered={recovered} />
        <AgentReasoning events={events} />
        <MetricsDashboard recovered={Boolean(result?.reportMarkdown.includes("鎭㈠")) || recovered} />
        <ProtocolInspector protocol={protocol} bundles={bundles} />
        <ManifestCatalog manifest={manifest} nativeSourceCount={nativeSourceCount} />
        <ConfigPanel mode={mode} endpoint={endpoint} runtime={runtime} protocol={protocol} modelConfig={agentModel} onOpenSettings={() => setSettingsOpen(true)} />
        <ToolCallTrace calls={calls} />
        <ConfirmationCenter result={result} onConfirm={() => run(true)} running={running} />
        <AuditReport result={result} />
      </main>
      {settingsOpen ? <AgentModelSettingsPage
        modelConfig={agentModel}
        onClose={() => setSettingsOpen(false)}
        onSave={(next) => { setAgentModel(saveAgentModelConfig(next)); setSettingsOpen(false); }}
        onReset={() => setAgentModel(resetAgentModelConfig())}
      /> : null}
      <AgentChatConsole
        open={chatOpen}
        messages={chatMessages}
        input={chatInput}
        busy={chatBusy}
        onInput={setChatInput}
        onSend={() => chat()}
        onQuickAsk={(text) => chat(text)}
        onToggle={() => setChatOpen((value) => !value)}
        onOpenSettings={() => setSettingsOpen(true)}
        modelConfig={agentModel}
      />
    </div>
  );
}

function ScenarioTimeline({ events, activePhase }: { events: AgentEvent[]; activePhase: string }) {
  const phases = ["discover", "inspect", "diagnose", "plan", "confirm", "execute", "verify", "report"];
  return <section className="glass-card timeline-card">
    <SectionTitle icon={<Workflow />} title={"\u573a\u666f\u65f6\u95f4\u7ebf"} sub={"\u5206\u955c\u5f0f\u81ea\u52a8\u64ad\u653e / \u5355\u6b65\u63a8\u8fdb\u5267\u672c"} />
    <div className="phase-rail">
      {phases.map((phase, index) => <motion.div key={phase} className={`phase-dot ${phase === activePhase ? "active" : events.some((event) => event.phase === phase) ? "done" : ""}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }}>
        <span>{index + 1}</span><b>{phase}</b>
      </motion.div>)}
    </div>
    <div className="event-list">
      {events.slice(-8).map((event) => <motion.div key={event.id} className={`event-item ${event.level}`} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }}>
        <strong>{event.title}</strong><p>{event.detail}</p>
      </motion.div>)}
    </div>
  </section>;
}

function DeviceTopology({ recovered }: { recovered: boolean }) {
  const nodes: Node[] = [
    { id: "subnet", position: { x: 0, y: 70 }, data: { label: "subnet-node\n\u4e1c\u533a\u4ea7\u7ebf 3" }, className: "node-blue" },
    { id: "svc", position: { x: 220, y: 20 }, data: { label: "node-service\ndevice-ingest-east" }, className: recovered ? "node-green" : "node-red" },
    { id: "sg", position: { x: 450, y: 20 }, data: { label: "service-group\nhealth" }, className: recovered ? "node-green" : "node-red" },
    { id: "hub", position: { x: 450, y: 150 }, data: { label: "pod-hub-east-03\nqueue" }, className: recovered ? "node-green" : "node-orange" },
    { id: "podA", position: { x: 710, y: 50 }, data: { label: "pod-ingest-east-a\nC++ primary" }, className: recovered ? "node-green" : "node-red" },
    { id: "podB", position: { x: 710, y: 180 }, data: { label: "pod-ingest-east-b\nC standby" }, className: "node-green" },
    { id: "gw", position: { x: 980, y: 95 }, data: { label: "gateway-east-01\nconfig drift" }, className: recovered ? "node-green" : "node-red pulse" },
    { id: "plc", position: { x: 1210, y: 40 }, data: { label: "plc-line-3" }, className: recovered ? "node-green" : "node-orange" },
    { id: "sensor", position: { x: 1210, y: 180 }, data: { label: "32 sensors" }, className: recovered ? "node-green" : "node-orange" }
  ];
  const edges: Edge[] = [
    ["subnet", "svc"], ["svc", "sg"], ["sg", "hub"], ["hub", "podA"], ["hub", "podB"], ["podA", "gw"], ["podB", "gw"], ["gw", "plc"], ["gw", "sensor"]
  ].map(([source, target]) => ({ id: `${source}-${target}`, source, target, animated: !recovered, className: recovered ? "edge-ok" : "edge-warn" }));
  return <section className="glass-card topology-card">
    <SectionTitle icon={<Network />} title={"\u8bbe\u5907\u62d3\u6251"} sub={"root-center / C++ edge / ifrpc-c edge \u7ea7\u8054\u62d3\u6251"} />
    <ReactFlow nodes={nodes} edges={edges} fitView nodesDraggable={false} zoomOnScroll={false} panOnScroll={false}>
      <Background color="rgba(67,230,255,.18)" gap={18} />
      <Controls showInteractive={false} />
    </ReactFlow>
  </section>;
}

function AgentReasoning({ events }: { events: AgentEvent[] }) {
  const cards = events.filter((event) => ["discover", "diagnose", "plan", "confirm", "execute", "report"].includes(event.phase)).slice(-6);
  return <section className="glass-card reasoning-card">
    <SectionTitle icon={<Bot />} title={"Agent \u63a8\u7406\u8fc7\u7a0b"} sub={"\u89c2\u5bdf \u2192 \u8ba1\u5212 \u2192 \u5de5\u5177\u9009\u62e9 \u2192 \u786e\u8ba4\u7406\u7531"} />
    {cards.map((event) => <div key={event.id} className={`reasoning-step ${event.level}`}><span>{event.phase}</span><b>{event.title}</b><p>{event.detail}</p></div>)}
  </section>;
}

function MetricsDashboard({ recovered }: { recovered: boolean }) {
  const option = {
    backgroundColor: "transparent",
    color: ["#43e6ff", "#ffb84d", "#7cffb2"],
    tooltip: { trigger: "axis" },
    legend: { textStyle: { color: "#b7c7e6" } },
    grid: { left: 36, right: 12, top: 36, bottom: 24 },
    xAxis: { type: "category", data: ["09:10", "09:14", "09:18", "09:22", "09:26", "09:30"], axisLabel: { color: "#9eb4d4" } },
    yAxis: { type: "value", axisLabel: { color: "#9eb4d4" }, splitLine: { lineStyle: { color: "rgba(158,180,212,.16)" } } },
    series: [
      { name: "p95 \u5ef6\u8fdf /10", type: "line", smooth: true, data: recovered ? [52, 67, 148, 96, 34, 21] : [52, 67, 148, 151, 146, 149] },
      { name: "\u961f\u5217\u6df1\u5ea6 /20", type: "line", smooth: true, data: recovered ? [18, 42, 92, 63, 18, 6] : [18, 42, 92, 94, 91, 90] },
      { name: "\u5065\u5eb7\u8bc4\u5206", type: "line", smooth: true, data: recovered ? [98, 92, 62, 76, 88, 94] : [98, 92, 62, 61, 60, 62] }
    ]
  };
  return <section className="glass-card metrics-card">
    <SectionTitle icon={<Gauge />} title={"\u6307\u6807\u4eea\u8868\u76d8"} sub={"\u5ef6\u8fdf\u3001\u961f\u5217\u3001\u5728\u7ebf\u7387\u548c\u670d\u52a1\u7ec4\u5065\u5eb7\u5ea6"} />
    <ReactECharts option={option} style={{ height: 260 }} />
  </section>;
}

function ProtocolInspector({ protocol, bundles }: { protocol: AiProtocol; bundles: Record<AiProtocol, ProtocolBundle> | null }) {
  const bundle = bundles?.[protocol];
  const sample = bundle?.tools[0];
  return <section className="glass-card protocol-card">
    <SectionTitle icon={<Cpu />} title={"\u534f\u8bae\u68c0\u67e5\u5668"} sub={"\u540c\u4e00 ifrpc \u5de5\u5177\u81ea\u52a8\u9002\u914d\u591a\u79cd AI \u534f\u8bae"} />
    <div className="protocol-tabs">
      {Object.entries(protocolLabels).map(([key, label]) => <span key={key} className={key === protocol ? "selected" : ""}>{label}</span>)}
    </div>
    <pre>{JSON.stringify(sample ?? {}, null, 2).slice(0, 1800)}</pre>
  </section>;
}

function ManifestCatalog({ manifest, nativeSourceCount }: { manifest: AgentManifest | null; nativeSourceCount: number }) {
  return <section className="glass-card catalog-card">
    <SectionTitle icon={<RadioTower />} title={"\u80fd\u529b\u76ee\u5f55"} sub={"\u5de5\u5177 / \u5206\u7ec4 / \u8d44\u6e90 / \u63d0\u793a\u8bcd / Agent \u5143\u6570\u636e"} />
    <div className="stats-row">
      <Stat label={"\u5de5\u5177"} value={manifest?.tools.length ?? 0} />
      <Stat label={"\u5206\u7ec4"} value={manifest?.groups.length ?? 0} />
      <Stat label={"\u8d44\u6e90"} value={manifest?.resources.length ?? 0} />
      <Stat label={"\u539f\u751f\u670d\u52a1"} value={nativeSourceCount} />
    </div>
    <div className="tool-chips">
      {manifest?.tools.map((tool) => <span key={tool.name} className={tool.agent.confirm_required ? "risk" : "safe"}>{tool.name}</span>)}
    </div>
  </section>;
}

function AgentModelSettingsPage({
  modelConfig,
  onSave,
  onReset,
  onClose
}: {
  modelConfig: BrowserModelConfig;
  onSave: (config: BrowserModelConfig) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<BrowserModelConfig>(modelConfig);
  const [notice, setNotice] = useState<string>("");

  function patch(value: Partial<BrowserModelConfig>): void {
    setDraft((current) => normalizeModelConfig({ ...current, ...value }));
  }

  async function probe(): Promise<void> {
    setNotice("\u6b63\u5728\u6d4b\u8bd5\u6a21\u578b\u8fde\u63a5\u002e\u002e\u002e");
    try {
      if (draft.provider === "none" || !draft.enabled) {
        setNotice("\u6a21\u578b\u5df2\u7981\u7528\uff1a\u0041\u0067\u0065\u006e\u0074\u0020\u0043\u0068\u0061\u0074\u0020\u5c06\u65e0\u6cd5\u8c03\u7528\u771f\u5b9e\u5927\u6a21\u578b\u3002");
        return;
      }
      if (draft.provider === "ollama") {
        const base = trimTrailingSlash(draft.baseUrl);
        const url = base.endsWith("/api") || base.includes("/api/ollama") ? `${base}/tags` : `${base}/api/tags`;
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`);
        const body = await response.json() as { models?: Array<{ name?: string; model?: string }> };
        const models = body.models?.map((item) => item.name ?? item.model).filter(Boolean).slice(0, 6).join(", ");
        setNotice(`\u8fde\u63a5\u6210\u529f\u3002\u53ef\u7528\u6a21\u578b\uff1a${models || "\u672a\u8fd4\u56de\u6a21\u578b\u5217\u8868"}`);
        return;
      }
      setNotice("\u5f53\u524d\u0020\u0070\u0072\u006f\u0076\u0069\u0064\u0065\u0072\u0020\u4f1a\u5728\u5bf9\u8bdd\u65f6\u6309\u5bf9\u5e94\u534f\u8bae\u8c03\u7528\u3002\u771f\u5b9e\u0020\u004b\u0065\u0079\u0020\u5efa\u8bae\u4fdd\u5b58\u5728\u672c\u5730\u6216\u4f01\u4e1a\u7f51\u5173\u4e2d\uff0c\u524d\u7aef\u53ea\u586b\u5199\u4ee3\u7406\u0020\u0062\u0061\u0073\u0065\u0055\u0072\u006c\u3002");
    } catch (err) {
      setNotice(`\u8fde\u63a5\u5931\u8d25\uff1a${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return <div className="settings-overlay" role="dialog" aria-modal="true">
    <motion.section className="glass-card settings-page" initial={{ opacity: 0, y: 26, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
      <div className="settings-head">
        <SectionTitle icon={<Settings />} title={"\u0041\u0067\u0065\u006e\u0074\u0020\u6a21\u578b\u8bbe\u7f6e"} sub={"\u0057\u0065\u0062\u0020\u8bbe\u7f6e\u4f1a\u8986\u76d6\u0020\u002e\u0065\u006e\u0076\u0020\u002f\u0020\u0056\u0049\u0054\u0045\u005f\u0041\u0049\u005f\u004d\u004f\u0044\u0045\u004c\u005f\u002a\uff1b\u0041\u0067\u0065\u006e\u0074\u0020\u0043\u0068\u0061\u0074\u0020\u0043\u006f\u006e\u0073\u006f\u006c\u0065\u0020\u4e0e\u0020\u0041\u0067\u0065\u006e\u0074\u0020\u0052\u0075\u006e\u0074\u0069\u006d\u0065\u0020\u5171\u7528\u6b64\u914d\u7f6e"} />
        <button className="chat-close" type="button" onClick={onClose}>×</button>
      </div>
      <div className="settings-body">
        <div className="settings-form">
          <label className="switch-row">
            <input type="checkbox" checked={draft.enabled} onChange={(event) => patch({ enabled: event.target.checked })} />
            <span>{"\u542f\u7528\u771f\u5b9e\u5927\u6a21\u578b"}</span>
          </label>
          <label>{"\u6a21\u578b\u534f\u8bae"}
            <select value={draft.provider} onChange={(event) => patch({ provider: event.target.value as AiModelProvider })}>
              {modelProviders.map((provider) => <option key={provider} value={provider}>{providerLabel(provider)}</option>)}
            </select>
          </label>
          <label>{"\u670d\u52a1\u5730\u5740"}
            <input value={draft.baseUrl} onChange={(event) => patch({ baseUrl: event.target.value })} placeholder={"/api/ollama \u6216 https://your-gateway.example.com"} />
          </label>
          <label>{"\u6a21\u578b"}
            <input value={draft.model} onChange={(event) => patch({ model: event.target.value })} placeholder="qwen3:4b / gpt-4.1-mini / claude-3-5-sonnet-latest" />
          </label>
          <label>{"\u0041\u0050\u0049\u0020\u004b\u0065\u0079\uff08\u6f14\u793a\u7528\uff0c\u53ef\u7559\u7a7a\uff09"}
            <input type="password" value={draft.apiKey ?? ""} onChange={(event) => patch({ apiKey: event.target.value || undefined })} placeholder={"\u4e0d\u8981\u586b\u5199\u751f\u4ea7\u0020\u004b\u0065\u0079\uff1b\u63a8\u8350\u4f7f\u7528\u7f51\u5173\u4ee3\u7406"} />
          </label>
          <label>{"\u5bc6\u94a5\u5f15\u7528"}
            <input value={draft.apiKeyRef ?? ""} onChange={(event) => patch({ apiKeyRef: event.target.value || undefined })} placeholder="AI_MODEL_API_KEY" />
          </label>
          <label>{"\u8d85\u65f6 / ms"}
            <input type="number" min={1000} step={1000} value={draft.timeoutMs} onChange={(event) => patch({ timeoutMs: Number(event.target.value) || 60000 })} />
          </label>
        </div>
        <div className="settings-preview">
          <h3>{"\u5f53\u524d\u751f\u6548\u9884\u89c8"}</h3>
          <pre>{JSON.stringify({
            source: "Web \u8986\u76d6 > .env/VITE_AI_MODEL_*",
            enabled: draft.enabled,
            provider: draft.provider,
            baseUrl: draft.baseUrl,
            model: draft.model,
            timeoutMs: draft.timeoutMs,
            apiKey: draft.apiKey ? "***" : "",
            apiKeyRef: draft.apiKeyRef ?? ""
          }, null, 2)}</pre>
          <p>{"\u002e\u0065\u006e\u0076\u0020\u4ecd\u7136\u662f\u9ed8\u8ba4\u914d\u7f6e\u5165\u53e3\uff1b\u672c\u9875\u9762\u4fdd\u5b58\u540e\u5199\u5165\u6d4f\u89c8\u5668\u0020\u006c\u006f\u0063\u0061\u006c\u0053\u0074\u006f\u0072\u0061\u0067\u0065\uff0c\u5237\u65b0\u540e\u7ee7\u7eed\u8986\u76d6\u0020\u002e\u0065\u006e\u0076\u3002\u70b9\u51fb\u201c\u6062\u590d\u0020\u002e\u0065\u006e\u0076\u0020\u9ed8\u8ba4\u503c\u201d\u4f1a\u5220\u9664\u0020\u0057\u0065\u0062\u0020\u8986\u76d6\u3002"}</p>
          {notice ? <div className="settings-notice">{notice}</div> : null}
        </div>
      </div>
      <div className="settings-actions">
        <button className="secondary" type="button" onClick={probe}><RadioTower size={16} />{"\u6d4b\u8bd5\u8fde\u63a5"}</button>
        <button className="secondary" type="button" onClick={() => { onReset(); setDraft(resetAgentModelConfig()); setNotice("\u5df2\u6062\u590d\u0020\u002e\u0065\u006e\u0076\u0020\u002f\u0020\u0056\u0049\u0054\u0045\u005f\u0041\u0049\u005f\u004d\u004f\u0044\u0045\u004c\u005f\u002a\u0020\u9ed8\u8ba4\u503c\u3002\u82e5\u0020\u002e\u0065\u006e\u0076\u0020\u5df2\u4fee\u6539\uff0c\u8bf7\u91cd\u65b0\u0020\u0062\u0075\u0069\u006c\u0064\u0020\u524d\u7aef\u3002"); }}><RotateCcw size={16} />{"\u6062\u590d\u0020\u002e\u0065\u006e\u0076\u0020\u9ed8\u8ba4\u503c"}</button>
        <button className="primary" type="button" onClick={() => onSave(draft)}><Save size={16} />{"\u4fdd\u5b58\u5e76\u5e94\u7528"}</button>
      </div>
    </motion.section>
  </div>;
}


function renderInlineMarkdown(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index === undefined) continue;
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith("**")) {
      nodes.push(<strong key={`b-${match.index}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`")) {
      nodes.push(<code key={`c-${match.index}`}>{token.slice(1, -1)}</code>);
    }
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function MarkdownMessage({ text, streaming }: { text: string; streaming?: boolean }) {
  const blocks = text.split(/```/g);
  return <div className="markdown-message">
    {blocks.map((block, blockIndex) => {
      if (blockIndex % 2 === 1) {
        const [firstLine, ...rest] = block.split("\n");
        const lang = firstLine.trim().match(/^[a-zA-Z0-9_-]+$/) ? firstLine.trim() : "";
        const code = lang ? rest.join("\n") : block;
        return <pre key={`code-${blockIndex}`} className="markdown-code"><code>{code.trim()}</code></pre>;
      }
      return block.split("\n").map((line, lineIndex) => {
        const key = `line-${blockIndex}-${lineIndex}`;
        const trimmed = line.trim();
        if (!trimmed) return <div key={key} className="markdown-spacer" />;
        if (trimmed.startsWith("### ")) return <h4 key={key}>{renderInlineMarkdown(trimmed.slice(4))}</h4>;
        if (trimmed.startsWith("## ")) return <h3 key={key}>{renderInlineMarkdown(trimmed.slice(3))}</h3>;
        if (trimmed.startsWith("# ")) return <h2 key={key}>{renderInlineMarkdown(trimmed.slice(2))}</h2>;
        const listMatch = trimmed.match(/^([-*]|\d+\.)\s+(.+)$/);
        if (listMatch) return <div key={key} className="markdown-list-item"><span>{listMatch[1]}</span><p>{renderInlineMarkdown(listMatch[2])}</p></div>;
        return <p key={key}>{renderInlineMarkdown(trimmed)}</p>;
      });
    })}
    {streaming ? <span className="typing-cursor">{"\u258c"}</span> : null}
  </div>;
}

function ThinkingIndicator() {
  return <div className="thinking-line">
    <span className="thinking-orbit"><i /><i /><i /></span>
    <em>{"\u6b63\u5728\u601d\u8003 / \u8c03\u7528\u5de5\u5177 / \u6c47\u603b\u8bc1\u636e"}</em>
  </div>;
}

function AgentChatConsole({
  open,
  messages,
  input,
  busy,
  onInput,
  onSend,
  onQuickAsk,
  onToggle,
  onOpenSettings,
  modelConfig
}: {
  open: boolean;
  messages: ChatMessage[];
  input: string;
  busy: boolean;
  onInput: (value: string) => void;
  onSend: () => void;
  onQuickAsk: (text: string) => void;
  onToggle: () => void;
  onOpenSettings: () => void;
  modelConfig: BrowserModelConfig;
}) {
  const quickPrompts = [
    "当前 ifrpc 暴露了哪些 Agent 工具？",
    "帮我查看上海东区产线 3 的异常范围",
    "查询受影响生产订单和交期",
    "查询网关备件库存并预留",
    "查询维修工单并安排工程师派工",
    "诊断根因并给出证据",
    "生成 dry-run 处置计划",
    "确认执行修复",
    "生成审计报告"
  ];
  return <div className={`floating-chat ${open ? "open" : "closed"}`}>
    <button className="chat-launcher" type="button" onClick={onToggle} aria-label={"\u6253\u5f00 Agent \u5bf9\u8bdd\u63a7\u5236\u53f0"}>
      <MessageSquare size={22} />
      <span>{"Agent \u5bf9\u8bdd"}</span>
      {busy ? <i className="thinking-dot" /> : null}
    </button>
    {open ? <motion.section className="glass-card chat-card floating-chat-panel" initial={{ opacity: 0, y: 24, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
      <div className="chat-header">
        <SectionTitle icon={<MessageSquare />} title={"Agent \u5bf9\u8bdd\u63a7\u5236\u53f0"} sub="像 AI 助手一样对话调用 ifrpc MCP 工具" />
        <button className="chat-close" type="button" onClick={onToggle}>×</button>
      </div>
      <div className="quick-prompts">
        {quickPrompts.map((prompt) => <button key={prompt} type="button" onClick={() => onQuickAsk(prompt)} disabled={busy}>{prompt}</button>)}
      </div>
      <div className="model-config model-config-readonly compact-model-config">
        <span className="model-pill"><i>{"\u534f\u8bae"}</i><b>{providerLabel(modelConfig.provider)}</b></span>
        <span className="model-pill"><i>{"\u6a21\u578b"}</i><b>{modelConfig.model}</b></span>
        <span className="model-pill wide"><i>{"\u670d\u52a1\u5730\u5740"}</i><code>{modelConfig.baseUrl}</code></span>
        <span className="model-pill"><i>{"\u5bc6\u94a5"}</i><b>{modelConfig.apiKey ? "\u5df2\u914d\u7f6e" : modelConfig.apiKeyRef ? `\u5f15\u7528 ${modelConfig.apiKeyRef}` : "\u65e0\u9700/\u672a\u914d\u7f6e"}</b></span>
      </div>
      <div className="chat-feed">
        {messages.map((message) => <motion.div key={message.id} className={`chat-message ${message.role}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <b>{message.role === "user" ? "\u4f60" : "ifrpc Agent"}</b>
          <MarkdownMessage text={message.text} streaming={message.streaming} />
          {message.streaming ? <ThinkingIndicator /> : null}
          {message.data ? <pre>{JSON.stringify(message.data, null, 2).slice(0, 1400)}</pre> : null}
        </motion.div>)}
      </div>
      <form className="chat-input" onSubmit={(event) => { event.preventDefault(); onSend(); }}>
        <input value={input} onChange={(event) => onInput(event.target.value)} placeholder="例如：查询订单、预留备件、安排派工、诊断根因" />
        <button className="primary" type="submit" disabled={busy || !input.trim()}><Send size={16} />发送</button>
      </form>
    </motion.section> : null}
  </div>;
}

function ConfigPanel({ mode, endpoint, runtime, protocol, modelConfig, onOpenSettings }: { mode: DemoMode; endpoint: string; runtime: AgentRuntimeKind; protocol: AiProtocol; modelConfig: BrowserModelConfig; onOpenSettings: () => void }) {
  return <section className="glass-card config-card">
    <SectionTitle icon={<Cpu />} title={"\u914d\u7f6e\u9762\u677f"} sub={".env / YAML / JSON / CLI / Web \u8fd0\u884c\u65f6\u8986\u76d6"} />
    <div className="config-grid">
      <div><span>{"\u8fd0\u884c\u6a21\u5f0f"}</span><b>{mode === "live" ? "\u5b9e\u65f6 ifrpc" : "\u79bb\u7ebf\u56de\u653e"}</b></div>
      <div><span>{"\u5165\u53e3\u5730\u5740"}</span><b>{endpoint}</b></div>
      <div><span>{"\u8fd0\u884c\u65f6"}</span><b>{runtime === "lite" ? "\u8f7b\u91cf\u8fd0\u884c\u65f6" : "LangGraph \u6846\u67b6"}</b></div>
      <div><span>{"\u534f\u8bae"}</span><b>{protocolLabels[protocol]}</b></div>
      <div><span>{"\u6743\u9650\u6863\u4f4d"}</span><b>{"\u8fd0\u7ef4\u4eba\u5458"}</b></div>
      <div><span>{"\u786e\u8ba4\u7b56\u7565"}</span><b>{"\u5148\u9884\u6f14\u518d\u786e\u8ba4"}</b></div>
      <div><span>{"\u6a21\u578b\u534f\u8bae"}</span><b>{providerLabel(modelConfig.provider)}</b></div>
      <div><span>{"\u6a21\u578b"}</span><b>{modelConfig.model}</b></div>
      <div><span>{"\u6a21\u578b\u5730\u5740"}</span><b>{modelConfig.baseUrl}</b></div>
      <div><span>{"\u914d\u7f6e\u6765\u6e90"}</span><b>{"Web \u8986\u76d6 / .env"}</b></div>
    </div>
    <button className="secondary full" type="button" onClick={onOpenSettings}><Settings size={16} />{"\u6253\u5f00\u6a21\u578b\u8bbe\u7f6e"}</button>
    <p className="config-note">{"\u4f18\u5148\u7ea7\uff1aCLI \u53c2\u6570 > Web \u4e34\u65f6\u8bbe\u7f6e > \u73af\u5883\u53d8\u91cf > YAML/JSON > \u5185\u7f6e\u9ed8\u8ba4\u503c\u3002Compose \u9ed8\u8ba4 live\uff0c\u79bb\u7ebf\u6f14\u793a\u53ef\u5207\u6362\u5230 mock\u3002"}</p>
  </section>;
}

function ToolCallTrace({ calls }: { calls: WorkflowResult["toolCalls"] }) {
  return <section className="glass-card trace-card">
    <SectionTitle icon={<Activity />} title={"\u5de5\u5177\u8c03\u7528\u8ddf\u8e2a"} sub={"MCP \u8bf7\u6c42\u3001\u54cd\u5e94\u3001\u8017\u65f6\u3001\u786e\u8ba4\u72b6\u6001\u548c arguments_hash"} />
    <div className="trace-table">
      {calls.slice(-12).map((call) => <div key={call.id} className="trace-row">
        <span>{call.tool_name}</span><b>{call.result_code}</b><em>{call.duration_ms}ms</em><code>{call.arguments_hash}</code><i>{call.confirmed ? "\u5df2\u786e\u8ba4" : call.dry_run ? "\u9884\u6f14" : "\u53ea\u8bfb"}</i>
      </div>)}
    </div>
  </section>;
}

function ConfirmationCenter({ result, onConfirm, running }: { result: WorkflowResult | null; onConfirm: () => void; running: boolean }) {
  const pending = result?.pendingConfirmations ?? [];
  return <section className="glass-card confirm-card">
    <SectionTitle icon={<AlertTriangle />} title={"\u786e\u8ba4\u4e2d\u5fc3"} sub={"\u9ad8\u98ce\u9669\u52a8\u4f5c dry-run \u8ba1\u5212\u4e0e\u4eba\u5de5\u786e\u8ba4"} />
    {pending.length ? pending.map((item) => <div key={item.tool_name} className="confirm-item"><b>{item.tool_name}</b><p>{item.reason}</p></div>) : <div className="success-banner"><CheckCircle2 size={18} /> {"\u5f53\u524d\u65e0\u5f85\u786e\u8ba4\u52a8\u4f5c"}</div>}
    <button className="danger full" disabled={!pending.length || running} onClick={onConfirm}>{"\u786e\u8ba4\u6267\u884c\u9ad8\u98ce\u9669\u4fee\u590d\u52a8\u4f5c"}</button>
  </section>;
}

function AuditReport({ result }: { result: WorkflowResult | null }) {
  return <section className="glass-card report-card">
    <SectionTitle icon={<FileText />} title={"\u5ba1\u8ba1\u62a5\u544a"} sub={"Markdown / JSON \u5ba1\u8ba1\u62a5\u544a"} />
    <pre>{result?.reportMarkdown ?? "\u7b49\u5f85 Agent \u8fd0\u884c..."}</pre>
  </section>;
}

function SectionTitle({ icon, title, sub }: { icon: React.ReactNode; title: string; sub: string }) {
  return <div className="section-title"><span>{icon}</span><div><h2>{title}</h2><p>{sub}</p></div></div>;
}

function Stat({ label, value }: { label: string; value: number }) {
  return <div className="stat"><b>{value}</b><span>{label}</span></div>;
}

createRoot(document.getElementById("root")!).render(<App />);
