import { Command } from "commander";
import { loadDemoConfig } from "../config/loadConfig";
import { createMcpClient } from "../mcp/client";
import { runScenarioWithRuntime } from "../agent-common/runtimeFactory";
import type { AgentRuntimeKind, AiProtocol, DemoMode } from "../shared/types";

const program = new Command();
program
  .option("--runtime <runtime>", "lite | langgraph")
  .option("--protocol <protocol>", "mcp | openai-tools | anthropic-tools | gemini-functions | langchain-tools")
  .option("--mode <mode>", "mock | live")
  .option("--mcp-url <url>", "ifrpc MCP HTTP URL")
  .option("--use-ollama", "enable local Ollama review step")
  .option("--model <model>", "local model name, for example qwen3:4b")
  .option("--model-provider <provider>", "none | ollama | openai-compatible | anthropic-compatible | gemini-compatible")
  .option("--model-base-url <url>", "local model base URL")
  .option("--model-timeout-ms <ms>", "local model request timeout")
  .option("--auto-confirm", "auto confirm high-risk actions")
  .option("--no-auto-confirm", "stop at confirmation center")
  .parse(process.argv);

const opts = program.opts();
const cli = {
  runtime: opts.runtime as AgentRuntimeKind | undefined,
  protocol: opts.protocol as AiProtocol | undefined,
  mode: opts.mode as DemoMode | undefined,
  ifrpcMcpUrl: opts.mcpUrl as string | undefined,
  autoConfirm: process.argv.includes("--auto-confirm") ? true : process.argv.includes("--no-auto-confirm") ? false : undefined,
  model: {
    enabled: Boolean(opts.useOllama) || undefined,
    provider: opts.modelProvider ?? (opts.useOllama ? "ollama" : undefined),
    baseUrl: opts.modelBaseUrl,
    model: opts.model,
    timeoutMs: opts.modelTimeoutMs ? Number(opts.modelTimeoutMs) : undefined
  }
};
const config = loadDemoConfig({ cwd: process.cwd(), cli });
const client = createMcpClient(config.mode, config.ifrpcMcpUrl);
const result = await runScenarioWithRuntime({ runtime: config.runtime, protocol: config.protocol, client, autoConfirm: config.autoConfirm, model: config.model });

console.log(JSON.stringify({
  runtime: result.runtime,
  protocol: result.protocol,
  model: config.model,
  events: result.events.map((event) => ({ phase: event.phase, level: event.level, title: event.title, detail: event.detail })),
  toolCalls: result.toolCalls.map((call) => ({ tool_name: call.tool_name, result_code: call.result_code, dry_run: call.dry_run, confirmed: call.confirmed, hash: call.arguments_hash })),
  pendingConfirmations: result.pendingConfirmations,
  reportMarkdown: result.reportMarkdown
}, null, 2));
