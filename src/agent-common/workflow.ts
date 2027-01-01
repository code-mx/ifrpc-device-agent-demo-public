import type { AgentEvent, AgentRuntimeKind, AiProtocol, DemoConfig, JsonObject, JsonValue, McpClient, ToolCallRecord, WorkflowResult } from "../shared/types";
import { hashArguments, makeId, nowMs, parseStructuredText } from "../shared/utils";
import { askOllama, isOllamaEnabled, probeOllama } from "./ollama";

export interface WorkflowContext {
  runtime: AgentRuntimeKind;
  protocol: AiProtocol;
  client: McpClient;
  autoConfirm: boolean;
  model?: DemoConfig["model"];
  events: AgentEvent[];
  toolCalls: ToolCallRecord[];
  pendingConfirmations: Array<{ tool_name: string; reason: string; dryRun: JsonValue }>;
  reportMarkdown: string;
  scratch: Record<string, JsonValue>;
}

export function createWorkflowContext(options: {
  runtime: AgentRuntimeKind;
  protocol: AiProtocol;
  client: McpClient;
  autoConfirm: boolean;
  model?: DemoConfig["model"];
}): WorkflowContext {
  return { ...options, events: [], toolCalls: [], pendingConfirmations: [], reportMarkdown: "", scratch: {} };
}

export function finish(ctx: WorkflowContext): WorkflowResult {
  return {
    runtime: ctx.runtime,
    protocol: ctx.protocol,
    events: ctx.events,
    toolCalls: ctx.toolCalls,
    pendingConfirmations: ctx.pendingConfirmations,
    reportMarkdown: ctx.reportMarkdown
  };
}

export function addEvent(ctx: WorkflowContext, phase: AgentEvent["phase"], level: AgentEvent["level"], title: string, detail: string, data?: JsonValue): void {
  ctx.events.push({ id: makeId("evt"), at: nowMs(), phase, level, title, detail, data });
}

export async function callTool(ctx: WorkflowContext, toolName: string, args: JsonObject, title: string): Promise<JsonValue> {
  const started = nowMs();
  const response = await ctx.client.callTool(toolName, args);
  const contentText = response.content?.[0]?.text;
  const content = response.structuredContent ?? (contentText ? parseStructuredText(contentText) : null);
  const resultCode = response.isError
    ? response.error?.code ?? ((content as any)?.error?.code) ?? (typeof content === "string" && content.includes("confirmation_required") ? "confirmation_required" : "error")
    : "ok";
  const manifest = await ctx.client.getAgentManifest();
  const tool = manifest.tools.find((item) => item.name === toolName || item.method === toolName);
  const record: ToolCallRecord = {
    id: makeId("call"),
    at: nowMs(),
    runtime: ctx.runtime,
    protocol: ctx.protocol,
    tool_name: tool?.name ?? toolName,
    method: tool?.method ?? toolName,
    group: tool?.group ?? "unknown",
    arguments_hash: hashArguments(args),
    arguments: args,
    dry_run: Boolean(args.dry_run),
    confirmed: Boolean(args.confirmed),
    duration_ms: Math.max(1, nowMs() - started),
    result_code: resultCode,
    result_preview: content
  };
  ctx.toolCalls.push(record);
  addEvent(ctx, response.isError ? "confirm" : record.dry_run ? "plan" : "execute", response.isError ? "warning" : "success", title, `${toolName} -> ${resultCode} (${record.duration_ms}ms)`, content);
  return content;
}

export async function discover(ctx: WorkflowContext): Promise<void> {
  const manifest = await ctx.client.getAgentManifest();
  const tools = await ctx.client.listTools();
  const resources = await ctx.client.listResources();
  const prompts = await ctx.client.listPrompts();
  ctx.scratch.manifest = manifest as unknown as JsonValue;
  addEvent(ctx, "discover", "info", "读取 ifrpc Agent Manifest", `发现 ${manifest.tools.length} 个工具、${manifest.groups.length} 个分组、${manifest.resources.length} 个资源。`, { capabilities: manifest.capabilities, groups: manifest.groups });
  addEvent(ctx, "discover", "info", "加载 MCP tools/resources/prompts", `tools/list=${tools.tools.length}, resources/list=${resources.resources.length}, prompts/list=${prompts.prompts.length}`, { tools, resources, prompts });
}

export async function inspectTopology(ctx: WorkflowContext): Promise<void> {
  const selector = "site=shanghai-east,line=line-3";
  const objects = await callTool(ctx, "monitor.objects.query", { labelSelector: selector }, "按 selector 查询监视对象");
  const devices = await callTool(ctx, "devices.query", { labelSelector: selector }, "按 selector 查询产线设备");
  ctx.scratch.objects = objects;
  ctx.scratch.devices = devices;
  addEvent(ctx, "inspect", "warning", "确认异常范围", "异常集中在上海东区产线 3 的采集服务、pod-hub、gateway-east-01 与 PLC。", { selector });
}

export async function diagnose(ctx: WorkflowContext): Promise<void> {
  const metrics = await callTool(ctx, "monitor.metrics.query", { target: "device-ingest-east", window: "15m" }, "查询采集服务指标");
  const records = await callTool(ctx, "monitor.call_records.query", { service: "device-ingest-east", limit: 10 }, "查询 ifrpc 调用记录");
  const statuses = await callTool(ctx, "devices.get_status", { device_ids: ["gateway-east-01", "plc-line-3", "sensor-line3-17"] }, "读取关键设备状态");
  const findings = await callTool(ctx, "devices.diagnose", { device_ids: ["gateway-east-01", "plc-line-3"], include_evidence: true }, "执行根因诊断");
  ctx.scratch.metrics = metrics;
  ctx.scratch.records = records;
  ctx.scratch.statuses = statuses;
  ctx.scratch.findings = findings;
  addEvent(ctx, "diagnose", "danger", "定位根因", "配置 hash 漂移 + MQTT session churn + 队列积压共同导致采集延迟升高。", findings);
}

export async function plan(ctx: WorkflowContext): Promise<boolean> {
  const configDryRun = await callTool(ctx, "devices.apply_config_patch", { device_id: "gateway-east-01", patch: { mqtt_keepalive_sec: 45, session_expire_sec: 120 }, dry_run: true }, "dry-run 配置补丁");
  const sessionDryRun = await callTool(ctx, "devices.restart_session", { device_id: "gateway-east-01", dry_run: true }, "dry-run 重建设备会话");
  const trafficDryRun = await callTool(ctx, "monitor.service_group.switch_traffic", { service_group: "device-ingest-east", target_pod: "pod-ingest-east-b", percent: 35, dry_run: true }, "dry-run 服务组流量切换");
  await callTool(ctx, "devices.plan_firmware_rollout", { selector: "site=shanghai-east,line=line-3", target_version: "2.8.4", max_batch_percent: 10 }, "生成后续固件灰度计划");
  const dryRun = { configDryRun, sessionDryRun, trafficDryRun };
  ctx.scratch.dryRun = dryRun;
  addEvent(ctx, "plan", "warning", "生成处置计划", "只读查询已完成，高风险动作进入人工确认中心。", dryRun);
  if (!ctx.autoConfirm) {
    const blocked = await callTool(ctx, "devices.apply_config_patch", { device_id: "gateway-east-01", patch: { mqtt_keepalive_sec: 45 }, confirmed: false }, "验证确认拦截");
    ctx.pendingConfirmations.push({ tool_name: "devices.apply_config_patch", reason: "配置写入会改变设备运行状态。", dryRun: blocked });
    ctx.pendingConfirmations.push({ tool_name: "devices.restart_session", reason: "重建设备连接会产生短暂采集中断。", dryRun: sessionDryRun });
    ctx.pendingConfirmations.push({ tool_name: "monitor.service_group.switch_traffic", reason: "流量切换会影响服务组实时承载。", dryRun: trafficDryRun });
    addEvent(ctx, "confirm", "warning", "等待人工确认", "Web Confirmation Center 可确认后继续执行。", ctx.pendingConfirmations as unknown as JsonValue);
    return false;
  }
  return true;
}

export async function askLocalOllamaForReview(ctx: WorkflowContext): Promise<void> {
  if (!isOllamaEnabled(ctx.model)) {
    addEvent(ctx, "protocol", "info", "本地模型未启用", "当前运行使用确定性 Agent 流程；如需启用本地 Ollama，请传入 --use-ollama。");
    return;
  }

  const probe = await probeOllama(ctx.model.baseUrl, ctx.model.model, Math.min(ctx.model.timeoutMs, 8000));
  if (!probe.ok) {
    addEvent(ctx, "protocol", "warning", "本地 Ollama 不可用，回退确定性流程", probe.error ?? "未发现可用模型。", probe as unknown as JsonValue);
    return;
  }

  const selectedModel = probe.selectedModel;
  const dryRun = JSON.stringify(ctx.scratch.dryRun ?? {}, null, 2).slice(0, 4000);
  const findings = JSON.stringify(ctx.scratch.findings ?? {}, null, 2).slice(0, 3000);
  const prompt = [
    "你是工厂设备智能运维 Agent 的本地审阅模型。",
    "请基于 ifrpc Agent 的诊断发现和 dry-run 计划，用中文输出：1) 根因摘要；2) 执行风险；3) 是否建议人工确认后执行。",
    "请保持简洁，不要编造未给出的证据。",
    "",
    "【诊断发现】",
    findings,
    "",
    "【dry-run 计划】",
    dryRun
  ].join("\n");

  try {
    const answer = await askOllama({ baseUrl: ctx.model.baseUrl, model: selectedModel, prompt, timeoutMs: ctx.model.timeoutMs });
    ctx.scratch.ollama = {
      baseUrl: ctx.model.baseUrl,
      requestedModel: ctx.model.model,
      selectedModel,
      response: answer.response,
      totalDurationMs: answer.totalDurationMs
    };
    addEvent(ctx, "diagnose", "success", "本地 Ollama 推理完成", `模型 ${selectedModel} 已审阅诊断证据与 dry-run 计划。`, ctx.scratch.ollama);
  } catch (error) {
    addEvent(ctx, "protocol", "warning", "本地 Ollama 调用失败，回退确定性流程", error instanceof Error ? error.message : String(error), probe as unknown as JsonValue);
  }
}

export async function execute(ctx: WorkflowContext): Promise<void> {
  await callTool(ctx, "devices.apply_config_patch", { device_id: "gateway-east-01", patch: { mqtt_keepalive_sec: 45, session_expire_sec: 120 }, confirmed: true }, "确认后下发配置补丁");
  await callTool(ctx, "devices.restart_session", { device_id: "gateway-east-01", confirmed: true }, "确认后重建设备会话");
  await callTool(ctx, "monitor.service_group.switch_traffic", { service_group: "device-ingest-east", target_pod: "pod-ingest-east-b", percent: 35, confirmed: true }, "确认后切换服务组流量");
  await callTool(ctx, "monitor.node_service.restart_pod", { pod: "pod-ingest-east-a", reason: "clear stale ingest worker", confirmed: true }, "确认后重启异常 pod");
  addEvent(ctx, "execute", "success", "修复动作已执行", "配置、session、流量和 pod 处置完成，进入复查。", { confirmed_actions: 4 });
}

export async function verifyAndReport(ctx: WorkflowContext): Promise<void> {
  const metrics = await callTool(ctx, "monitor.metrics.query", { target: "device-ingest-east", window: "5m" }, "复查恢复指标");
  const status = await callTool(ctx, "devices.get_status", { device_ids: ["gateway-east-01", "plc-line-3", "sensor-line3-17"] }, "复查设备状态");
  const ticket = await callTool(ctx, "tickets.create", { title: "上海东区产线 3 采集延迟异常", severity: "P2", summary: "Agent 通过 ifrpc MCP 自动发现、诊断、dry-run、确认执行并完成恢复验证。" }, "创建运维工单") as { ticket_id?: string };
  await callTool(ctx, "tickets.append_evidence", { ticket_id: ticket.ticket_id ?? "INC-UNKNOWN", evidence: { metrics, status, calls: ctx.toolCalls.map((call) => ({ tool_name: call.tool_name, hash: call.arguments_hash, confirmed: call.confirmed, result_code: call.result_code })) } }, "追加工单证据");
  const report = await callTool(ctx, "reports.generate_incident_report", { ticket_id: ticket.ticket_id ?? "INC-UNKNOWN", format: "markdown" }, "生成审计报告") as { markdown?: string };
  ctx.reportMarkdown = report.markdown ?? buildFallbackReport(ctx);
  addEvent(ctx, "report", "success", "输出审计报告", "事件已闭环，可导出 Markdown/JSON。", { report: ctx.reportMarkdown });
}

export async function runSequentialWorkflow(ctx: WorkflowContext): Promise<WorkflowResult> {
  await discover(ctx);
  await inspectTopology(ctx);
  await diagnose(ctx);
  const canExecute = await plan(ctx);
  await askLocalOllamaForReview(ctx);
  if (canExecute) {
    await execute(ctx);
    await verifyAndReport(ctx);
  } else {
    ctx.reportMarkdown = buildFallbackReport(ctx);
  }
  return finish(ctx);
}

function buildFallbackReport(ctx: WorkflowContext): string {
  return `# ifrpc Agent 处置草案\n\n- Runtime: ${ctx.runtime}\n- Protocol: ${ctx.protocol}\n- Tool calls: ${ctx.toolCalls.length}\n- Pending confirmations: ${ctx.pendingConfirmations.length}\n`;
}
