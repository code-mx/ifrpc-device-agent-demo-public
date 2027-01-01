import type { AgentManifest, DeviceRecord, JsonObject, JsonValue, McpToolCallResponse, MonitorObject, ToolCallRecord } from "../shared/types";
import { hashArguments, makeId, nowMs } from "../shared/utils";
import { buildManifest, devices as seedDevices, monitorObjects as seedObjects } from "./data";
import { matchSelector } from "./selector";

interface GatewayState {
  monitorObjects: MonitorObject[];
  devices: DeviceRecord[];
  remediated: boolean;
  ticketId?: string;
  audit: ToolCallRecord[];
}

type Handler = (args: JsonObject) => JsonValue;

export class DemoIfRpcGateway {
  readonly endpoint: string;
  private state: GatewayState;
  private handlers: Record<string, Handler>;

  constructor(endpoint = "mock://ifrpc-agent-gateway") {
    this.endpoint = endpoint;
    this.state = {
      monitorObjects: structuredClone(seedObjects),
      devices: structuredClone(seedDevices),
      remediated: false,
      audit: []
    };
    this.handlers = this.createHandlers();
  }

  manifest(): AgentManifest {
    return buildManifest(this.endpoint);
  }

  audit(): ToolCallRecord[] {
    return [...this.state.audit];
  }

  async request(method: string, params: JsonObject = {}): Promise<JsonValue> {
    switch (method) {
      case "tools/list": return this.toolsList();
      case "tools/call": return this.toolsCall(params);
      case "resources/list": return this.resourcesList();
      case "resources/read": return this.resourcesRead(String(params.uri ?? ""));
      case "prompts/list": return this.promptsList();
      case "prompts/get": return this.promptsGet(String(params.name ?? ""), (params.arguments ?? {}) as JsonObject);
      case "__agent.manifest__": return this.manifest() as unknown as JsonValue;
      default:
        return { error: { code: "method-not-found", message: `Unknown MCP method ${method}` } };
    }
  }

  private toolsList(): JsonValue {
    return {
      tools: this.manifest().tools.map((tool) => ({
        name: tool.name,
        title: tool.display_name,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: {
          title: tool.display_name,
          readOnlyHint: tool.agent.readonly,
          destructiveHint: tool.agent.side_effect === "high",
          idempotentHint: tool.agent.idempotent,
          openWorldHint: false
        },
        ifrpc: {
          method: tool.method,
          group: tool.group,
          labels: tool.labels,
          metadata: tool.metadata,
          agent: tool.agent,
          risk: tool.risk,
          outputSchema: tool.outputSchema,
          examples: tool.examples
        }
      }))
    };
  }

  private toolsCall(params: JsonObject): McpToolCallResponse {
    const name = String(params.name ?? "");
    const args = ((params.arguments ?? {}) as JsonObject) ?? {};
    const tool = this.manifest().tools.find((item) => item.name === name || item.method === name);
    const started = nowMs();
    if (!tool) return this.errorResponse("tool-not-found", `Tool ${name} not found`);
    const dryRun = Boolean(args.dry_run);
    const confirmed = Boolean(args.confirmed);
    if ((tool.agent.confirm_required || tool.agent.side_effect === "high") && !dryRun && !confirmed) {
      const response = this.errorResponse("confirmation_required", `${tool.name} 需要 confirmed=true 后才会执行`, {
        tool_name: tool.name,
        reason: tool.risk.reason,
        suggested_next_step: "先传入 dry_run=true 获取计划，再由人工确认后传入 confirmed=true。"
      });
      this.recordAudit(tool.name, args, started, "confirmation_required", response.structuredContent ?? response.error ?? null);
      return response;
    }
    const handler = this.handlers[tool.name];
    if (!handler) return this.errorResponse("handler-missing", `No simulator handler for ${tool.name}`);
    try {
      const result = handler(args);
      this.recordAudit(tool.name, args, started, "ok", result);
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], structuredContent: result };
    } catch (error) {
      const response = this.errorResponse("invalid-argument", error instanceof Error ? error.message : String(error));
      this.recordAudit(tool.name, args, started, "invalid-argument", response.error ?? null);
      return response;
    }
  }

  private resourcesList(): JsonValue {
    return { resources: this.manifest().resources };
  }

  private resourcesRead(uri: string): JsonValue {
    const manifest = this.manifest();
    let payload: JsonValue;
    let mimeType = "application/json";
    if (uri === "ifrpc://agent/manifest") payload = manifest as unknown as JsonValue;
    else if (uri === "ifrpc://services") payload = { tools: manifest.tools };
    else if (uri.startsWith("ifrpc://groups/")) {
      const group = decodeURIComponent(uri.slice("ifrpc://groups/".length));
      payload = { group, tools: manifest.tools.filter((tool) => tool.group === group) };
    } else if (uri.endsWith("/schema")) {
      const toolName = uri.split("/")[3];
      const tool = manifest.tools.find((item) => item.name === toolName);
      payload = { inputSchema: tool?.inputSchema, outputSchema: tool?.outputSchema };
      mimeType = "application/schema+json";
    } else if (uri.endsWith("/examples")) {
      const toolName = uri.split("/")[3];
      const tool = manifest.tools.find((item) => item.name === toolName);
      payload = { examples: tool?.examples ?? [] };
    } else {
      payload = { error: { code: "resource-not-found", message: uri } };
    }
    return { contents: [{ uri, mimeType, text: JSON.stringify(payload, null, 2) }] };
  }

  private promptsList(): JsonValue {
    return { prompts: this.manifest().prompts };
  }

  private promptsGet(name: string, args: JsonObject): JsonValue {
    const toolName = String(args.tool_name ?? "devices.diagnose");
    const tool = this.manifest().tools.find((item) => item.name === toolName);
    return {
      description: this.manifest().prompts.find((prompt) => prompt.name === name)?.description ?? name,
      messages: [
        { role: "system", content: "你是 ifrpc 智能运维 Agent，请优先使用 manifest、schema、selector 与 dry-run。" },
        { role: "user", content: `围绕 ${tool?.name ?? toolName} 生成安全、可审计的操作建议。` }
      ]
    };
  }

  private createHandlers(): Record<string, Handler> {
    return {
      "monitor.objects.query": (args) => {
        const kind = args.kind ? String(args.kind) : undefined;
        const labelSelector = args.labelSelector ? String(args.labelSelector) : undefined;
        const metadataSelector = args.metadataSelector ? String(args.metadataSelector) : undefined;
        const objects = this.state.monitorObjects.filter((object) => (!kind || object.kind === kind) && matchSelector(object.labels, labelSelector) && matchSelector(object.metadata, metadataSelector));
        return { objects, count: objects.length };
      },
      "monitor.metrics.query": (args) => ({ target: args.target, window: args.window ?? "15m", series: this.metricsSeries() }),
      "monitor.call_records.query": () => ({ records: this.callRecords() }),
      "monitor.service_group.switch_traffic": (args) => {
        const plan = [`将 ${args.service_group} 的 ${args.percent}% 流量切换到 ${args.target_pod}`, "观察 5 分钟 p95 延迟和在线率", "若 health_score < 90 则回滚"];
        if (args.dry_run) return { changed: false, plan, estimated_impact: "32 台传感器连接将重新均衡" };
        this.state.remediated = true;
        this.patchObject("service-group-device-ingest-east", "recovering", { traffic_policy: `split-${args.percent}` });
        return { changed: true, plan, health_score_after: 94 };
      },
      "monitor.node_service.restart_pod": (args) => {
        if (args.dry_run) return { restarted: false, plan: [`排空 ${args.pod} 新流量`, "发送 SIGTERM 并等待优雅退出", "由 pod-hub 重新拉起实例"] };
        this.patchObject(String(args.pod), "recovering", { restarts: "1", p95_ms: "260" });
        return { restarted: true, message: `${args.pod} 已进入恢复状态` };
      },
      "devices.query": (args) => {
        const devices = this.state.devices.filter((device) => matchSelector(device.labels, args.labelSelector ? String(args.labelSelector) : undefined) && matchSelector(device.metadata, args.metadataSelector ? String(args.metadataSelector) : undefined) && (!args.status || device.status === args.status));
        return { devices, count: devices.length };
      },
      "devices.get_status": (args) => {
        const ids = Array.isArray(args.device_ids) ? args.device_ids.map(String) : [];
        return { statuses: this.state.devices.filter((device) => !ids.length || ids.includes(device.id)).map((device) => ({ ...device, latency_ms: this.state.remediated ? 180 : device.id === "gateway-east-01" ? 1480 : 730 })) };
      },
      "devices.diagnose": () => ({
        findings: [
          { root_cause: "gateway-east-01 配置 hash 漂移", confidence: 0.88, evidence: ["expected_config_hash != config_hash", "MQTT session churn high", "pod-ingest-east-a p95=1510ms"] },
          { root_cause: "device-ingest-east 队列积压", confidence: 0.76, evidence: ["queue_depth=1840", "service-group health_score=62"] }
        ],
        recommendation: "先 dry-run 配置补丁和 session 重建，确认后执行，并将 35% 流量切到 standby pod。"
      }),
      "devices.restart_session": (args) => {
        if (args.dry_run) return { restarted: false, plan: [`冻结 ${args.device_id} 新遥测 3 秒`, "关闭 stale MQTT session", "重新建立 session 并验证 heartbeat"] };
        this.state.remediated = true;
        this.patchDevice(String(args.device_id), "recovering", { mqtt_session_churn: "normal" });
        return { restarted: true, session_id: `sess-${Date.now().toString(36)}` };
      },
      "devices.plan_firmware_rollout": (args) => ({ plan_id: "FW-ROLL-20260625-L3", selector: args.selector, target_version: args.target_version, batches: [{ batch: 1, percent: args.max_batch_percent ?? 10, devices: ["sensor-line3-17"] }], requires_maintenance_window: true }),
      "devices.apply_config_patch": (args) => {
        if (args.dry_run) return { changed: false, before_hash: "cfg-drift-91a", after_hash: "cfg-7f2c", diff: args.patch, checks: ["schema valid", "owner approved", "rollback snapshot available"] };
        this.state.remediated = true;
        this.patchDevice(String(args.device_id), "recovering", { config_hash: "cfg-7f2c", expected_config_hash: "cfg-7f2c" });
        return { changed: true, before_hash: "cfg-drift-91a", after_hash: "cfg-7f2c" };
      },
      "tickets.create": (args) => {
        this.state.ticketId = "INC-20260625-0918";
        return { ticket_id: this.state.ticketId, title: args.title, severity: args.severity, created: true };
      },
      "tickets.append_evidence": (args) => ({ ticket_id: args.ticket_id, appended: true, evidence_keys: Object.keys((args.evidence ?? {}) as object) }),
      "production.orders.query": (args) => {
        const orders = [
          { order_id: "MO-20260706-3108", product: "工业温振传感器", line: args.line ?? "line-3", status: this.state.remediated ? "recovering" : "blocked", quantity: 3200, eta_minutes: this.state.remediated ? 35 : 90, blocker: "device-ingest-east telemetry delay" },
          { order_id: "MO-20260706-3112", product: "网关通信模组", line: args.line ?? "line-3", status: "at-risk", quantity: 1200, eta_minutes: 70, blocker: "material schedule variance" }
        ];
        return { orders: args.status ? orders.filter((order) => order.status === args.status) : orders, count: orders.length };
      },
      "production.order.expedite": (args) => {
        const plan = ["切换质检遥测到 standby ingest pod", "网关 heartbeat 恢复后释放 WIP", "通知产线主管与 MES 调度员"];
        if (args.dry_run) return { order_id: args.order_id, changed: false, plan, new_eta_minutes: 42 };
        this.state.remediated = true;
        return { order_id: args.order_id, changed: true, plan, new_eta_minutes: 35 };
      },
      "inventory.parts.query": (args) => {
        const parts = [
          { sku: "SP-GW-MQTT-01", name: "MQTT 网关通信模组", warehouse: "SH-EAST-MRO", available: 6, reserved: this.state.remediated ? 1 : 0, lead_time_hours: 8 },
          { sku: "SP-SENSOR-VIB-17", name: "温振传感器备件", warehouse: "SH-EAST-MRO", available: 48, reserved: 0, lead_time_hours: 2 },
          { sku: "SP-PLC-IO-08", name: "PLC IO 扩展板", warehouse: "SH-EAST-MRO", available: 3, reserved: 0, lead_time_hours: 8 }
        ];
        const keyword = args.keyword ? String(args.keyword) : "";
        return { parts: keyword ? parts.filter((part) => part.name.includes(keyword) || part.sku.includes(keyword)) : parts, count: parts.length };
      },
      "inventory.parts.reserve": (args) => {
        if (args.dry_run) return { reservation_id: "RSV-DRYRUN", sku: args.sku, quantity: args.quantity ?? 1, changed: false, message: "库存充足，可以预留" };
        return { reservation_id: "RSV-20260706-0031", sku: args.sku, quantity: args.quantity ?? 1, changed: true, message: "备件已为维修团队预留" };
      },
      "maintenance.work_orders.query": () => ({
        work_orders: [{ work_order_id: "WO-20260706-8842", title: "检查 gateway-east-01 通信模组与接地", status: this.state.remediated ? "dispatched" : "open", priority: "P2", assignee: this.state.remediated ? "上海东区设备工程师 A" : "unassigned", linked_incident: "INC-20260706-0918" }],
        count: 1
      }),
      "maintenance.work_order.dispatch": (args) => {
        if (args.dry_run) return { work_order_id: args.work_order_id, assignee: args.assignee ?? "上海东区设备工程师 A", changed: false, status: "dispatch-planned", eta_minutes: 18 };
        this.state.remediated = true;
        return { work_order_id: args.work_order_id, assignee: args.assignee ?? "上海东区设备工程师 A", changed: true, status: "dispatched", eta_minutes: 15 };
      },
      "reports.generate_incident_report": (args) => {
        const markdown = `# ${args.ticket_id} ifrpc 智能运维事件报告\n\n- 根因：gateway-east-01 配置漂移与 session churn\n- 处置：配置补丁、session 重建、流量切换\n- 结果：p95 延迟恢复到 210ms，服务组健康度 94\n- 审计调用数：${this.state.audit.length}\n`;
        return { markdown, json: { ticket_id: args.ticket_id, remediated: this.state.remediated, audit_count: this.state.audit.length } };
      }
    };
  }

  private metricsSeries(): JsonValue[] {
    if (this.state.remediated) {
      return [
        { metric: "p95_latency_ms", before: 1480, after: 210, unit: "ms" },
        { metric: "device_online_rate", before: 0.91, after: 0.995, unit: "ratio" },
        { metric: "queue_depth", before: 1840, after: 120, unit: "messages" },
        { metric: "service_group_health", before: 62, after: 94, unit: "score" }
      ];
    }
    return [
      { metric: "p95_latency_ms", value: 1480, unit: "ms" },
      { metric: "device_online_rate", value: 0.91, unit: "ratio" },
      { metric: "queue_depth", value: 1840, unit: "messages" },
      { metric: "service_group_health", value: 62, unit: "score" }
    ];
  }

  private callRecords(): JsonValue[] {
    return [
      { service: "device-ingest-east", method: "telemetry.ingest", code: "timeout", p95_ms: 1510, count: 189, retryable: true },
      { service: "device-ingest-east", method: "device.session.refresh", code: "mqtt-session-churn", p95_ms: 980, count: 64, retryable: true },
      ...this.state.audit.slice(-8)
    ];
  }

  private patchObject(id: string, status: MonitorObject["status"], metadata: Record<string, string>): void {
    const object = this.state.monitorObjects.find((item) => item.id === id || item.name === id);
    if (object) {
      object.status = status;
      object.metadata = { ...object.metadata, ...metadata };
    }
  }

  private patchDevice(id: string, status: DeviceRecord["status"], metadata: Record<string, string>): void {
    const device = this.state.devices.find((item) => item.id === id);
    if (device) {
      device.status = status;
      device.metadata = { ...device.metadata, ...metadata };
      device.lastSeenMs = Date.now();
    }
  }

  private errorResponse(code: string, message: string, details?: JsonValue): McpToolCallResponse {
    const body = { code, message, details };
    return { isError: true, error: body, structuredContent: { error: body }, content: [{ type: "text", text: JSON.stringify({ error: body }, null, 2) }] };
  }

  private recordAudit(toolName: string, args: JsonObject, started: number, resultCode: string, preview: JsonValue): void {
    const tool = this.manifest().tools.find((item) => item.name === toolName);
    this.state.audit.push({
      id: makeId("audit"),
      at: nowMs(),
      runtime: "lite",
      protocol: "mcp",
      tool_name: toolName,
      method: tool?.method ?? toolName,
      group: tool?.group ?? "unknown",
      arguments_hash: hashArguments(args),
      arguments: args,
      dry_run: Boolean(args.dry_run),
      confirmed: Boolean(args.confirmed),
      duration_ms: Math.max(1, nowMs() - started),
      result_code: resultCode,
      result_preview: preview
    });
  }
}

export function createDemoGateway(): DemoIfRpcGateway {
  return new DemoIfRpcGateway();
}
