import type { AgentManifest, DeviceRecord, IfRpcTool, MonitorObject } from "../shared/types";

const stringSchema = (description: string, examples: string[] = []) => ({ type: "string", description, examples });
const boolSchema = (description: string, defaultValue = false) => ({ type: "boolean", description, default: defaultValue });

function tool(partial: Omit<IfRpcTool, "labels" | "metadata" | "risk" | "auth" | "examples"> & {
  labels?: Record<string, string>;
  metadata?: Record<string, string>;
  examples?: unknown[];
}): IfRpcTool {
  const side = partial.agent.side_effect;
  return {
    ...partial,
    labels: { domain: partial.group.split(".")[0], group: partial.group, site: "shanghai-east", line: "line-3", ...(partial.labels ?? {}) },
    metadata: {
      "agent.tool_name": partial.name,
      "agent.group": partial.group,
      "agent.summary": partial.agent.summary,
      "agent.side_effect": side,
      "agent.confirm_required": String(partial.agent.confirm_required),
      ...(partial.metadata ?? {})
    },
    risk: {
      level: side === "high" ? "high" : side === "medium" ? "medium" : side === "unknown" ? "unknown" : "low",
      reason: partial.agent.confirm_required ? "会改变设备或服务运行状态，需要人工确认。" : "只读或低风险操作。"
    },
    auth: { scope: partial.agent.auth_scope, profile: ["operator", "admin", "developer"] },
    examples: partial.examples ?? []
  };
}

const commonAgent = {
  category: "device-ops",
  tags: ["ifrpc", "ops", "device"],
  retryable: true,
  timeout_ms: 3000,
  auth_scope: "ops:operator",
  owner: "ifrpc-demo"
};

export const demoTools: IfRpcTool[] = [
  tool({
    name: "monitor.objects.query",
    method: "monitor.objects.query",
    group: "monitor.inventory",
    display_name: "查询监视对象",
    description: "按 kind、labelSelector、metadataSelector 查询 pod、subnet-node、node-service、service-group、pod-hub。",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["pod", "subnet-node", "node-service", "service-group", "pod-hub"], description: "对象类型" },
        labelSelector: stringSchema("Kubernetes 子集风格标签 selector", ["site=shanghai-east,line=line-3"]),
        metadataSelector: stringSchema("元数据 selector", ["source.runtime=ifrpc-cpp"])
      }
    },
    outputSchema: { type: "object", properties: { objects: { type: "array", items: { type: "object" } } } },
    agent: { ...commonAgent, tool_name: "monitor.objects.query", group: "monitor.inventory", display_name: "查询监视对象", summary: "按 selector 查询监视中心对象", readonly: true, idempotent: true, side_effect: "none", confirm_required: false },
    examples: [{ labelSelector: "site=shanghai-east,line=line-3", kind: "node-service" }]
  }),
  tool({
    name: "monitor.metrics.query",
    method: "monitor.metrics.query",
    group: "monitor.telemetry",
    display_name: "查询运行指标",
    description: "查询 p95 延迟、在线率、队列积压、服务组健康度等指标。",
    inputSchema: { type: "object", required: ["target"], properties: { target: stringSchema("设备或服务目标"), window: stringSchema("时间窗口", ["15m"]) } },
    outputSchema: { type: "object", properties: { series: { type: "array", items: { type: "object" } } } },
    agent: { ...commonAgent, tool_name: "monitor.metrics.query", group: "monitor.telemetry", display_name: "查询运行指标", summary: "查询设备运维指标", readonly: true, idempotent: true, side_effect: "none", confirm_required: false },
    examples: [{ target: "device-ingest-east", window: "15m" }]
  }),
  tool({
    name: "monitor.call_records.query",
    method: "monitor.call_records.query",
    group: "monitor.telemetry",
    display_name: "查询调用记录",
    description: "查询 ifrpc 服务调用记录、错误码和耗时，用于根因分析。",
    inputSchema: { type: "object", properties: { service: stringSchema("服务名"), limit: { type: "number", default: 20 } } },
    outputSchema: { type: "object", properties: { records: { type: "array", items: { type: "object" } } } },
    agent: { ...commonAgent, tool_name: "monitor.call_records.query", group: "monitor.telemetry", display_name: "查询调用记录", summary: "查询调用审计和错误记录", readonly: true, idempotent: true, side_effect: "none", confirm_required: false },
    examples: [{ service: "device-ingest-east", limit: 10 }]
  }),
  tool({
    name: "monitor.service_group.switch_traffic",
    method: "monitor.service_group.switch_traffic",
    group: "monitor.remediation",
    display_name: "切换服务组流量",
    description: "将部分采集流量切到备用 pod，支持 dry_run 和 confirmed。",
    inputSchema: { type: "object", required: ["service_group", "target_pod", "percent"], properties: { service_group: stringSchema("服务组"), target_pod: stringSchema("备用 pod"), percent: { type: "number", minimum: 0, maximum: 100 }, dry_run: boolSchema("仅生成计划"), confirmed: boolSchema("人工确认") } },
    outputSchema: { type: "object", properties: { changed: { type: "boolean" }, plan: { type: "array", items: { type: "string" } } } },
    agent: { ...commonAgent, tool_name: "monitor.service_group.switch_traffic", group: "monitor.remediation", display_name: "切换服务组流量", summary: "高风险流量切换动作", readonly: false, idempotent: false, side_effect: "high", confirm_required: true, timeout_ms: 8000 },
    examples: [{ service_group: "device-ingest-east", target_pod: "pod-ingest-east-b", percent: 35, dry_run: true }]
  }),
  tool({
    name: "monitor.node_service.restart_pod",
    method: "monitor.node_service.restart_pod",
    group: "monitor.remediation",
    display_name: "重启服务 Pod",
    description: "重启指定 node-service 下的 pod，演示 ifrpc 高风险动作确认。",
    inputSchema: { type: "object", required: ["pod"], properties: { pod: stringSchema("pod 名称"), reason: stringSchema("重启原因"), dry_run: boolSchema("仅生成计划"), confirmed: boolSchema("人工确认") } },
    outputSchema: { type: "object", properties: { restarted: { type: "boolean" }, message: { type: "string" } } },
    agent: { ...commonAgent, tool_name: "monitor.node_service.restart_pod", group: "monitor.remediation", display_name: "重启服务 Pod", summary: "重启服务 pod", readonly: false, idempotent: false, side_effect: "high", confirm_required: true, timeout_ms: 10000 },
    examples: [{ pod: "pod-ingest-east-a", reason: "session churn", dry_run: true }]
  }),
  tool({
    name: "devices.query",
    method: "devices.query",
    group: "devices.inventory",
    display_name: "查询设备清单",
    description: "按标签和元数据 selector 查询工业设备。",
    inputSchema: { type: "object", properties: { labelSelector: stringSchema("设备标签 selector"), metadataSelector: stringSchema("设备元数据 selector"), status: stringSchema("设备状态") } },
    outputSchema: { type: "object", properties: { devices: { type: "array", items: { type: "object" } } } },
    agent: { ...commonAgent, tool_name: "devices.query", group: "devices.inventory", display_name: "查询设备清单", summary: "查询设备清单与状态", readonly: true, idempotent: true, side_effect: "none", confirm_required: false },
    examples: [{ labelSelector: "site=shanghai-east,line=line-3" }]
  }),
  tool({
    name: "devices.get_status",
    method: "devices.get_status",
    group: "devices.telemetry",
    display_name: "读取设备状态",
    description: "读取设备在线状态、固件版本、配置 hash、遥测延迟。",
    inputSchema: { type: "object", required: ["device_ids"], properties: { device_ids: { type: "array", items: { type: "string" }, description: "设备 ID" } } },
    outputSchema: { type: "object", properties: { statuses: { type: "array", items: { type: "object" } } } },
    agent: { ...commonAgent, tool_name: "devices.get_status", group: "devices.telemetry", display_name: "读取设备状态", summary: "读取设备健康状态", readonly: true, idempotent: true, side_effect: "none", confirm_required: false },
    examples: [{ device_ids: ["gateway-east-01", "plc-line-3"] }]
  }),
  tool({
    name: "devices.diagnose",
    method: "devices.diagnose",
    group: "devices.diagnosis",
    display_name: "设备根因诊断",
    description: "结合设备状态和指标返回根因候选、置信度和建议动作。",
    inputSchema: { type: "object", required: ["device_ids"], properties: { device_ids: { type: "array", items: { type: "string" } }, include_evidence: boolSchema("返回证据", true) } },
    outputSchema: { type: "object", properties: { findings: { type: "array", items: { type: "object" } }, recommendation: { type: "string" } } },
    agent: { ...commonAgent, tool_name: "devices.diagnose", group: "devices.diagnosis", display_name: "设备根因诊断", summary: "定位设备异常根因", readonly: true, idempotent: true, side_effect: "none", confirm_required: false, timeout_ms: 5000 },
    examples: [{ device_ids: ["gateway-east-01", "plc-line-3"], include_evidence: true }]
  }),
  tool({
    name: "devices.restart_session",
    method: "devices.restart_session",
    group: "devices.remediation",
    display_name: "重建设备会话",
    description: "重建设备采集 session，适合 MQTT session churn 或长期 stale 连接。",
    inputSchema: { type: "object", required: ["device_id"], properties: { device_id: stringSchema("设备 ID"), dry_run: boolSchema("仅生成计划"), confirmed: boolSchema("人工确认") } },
    outputSchema: { type: "object", properties: { restarted: { type: "boolean" }, session_id: { type: "string" } } },
    agent: { ...commonAgent, tool_name: "devices.restart_session", group: "devices.remediation", display_name: "重建设备会话", summary: "高风险设备连接重建", readonly: false, idempotent: false, side_effect: "high", confirm_required: true, timeout_ms: 8000 },
    examples: [{ device_id: "gateway-east-01", dry_run: true }]
  }),
  tool({
    name: "devices.plan_firmware_rollout",
    method: "devices.plan_firmware_rollout",
    group: "devices.change-plan",
    display_name: "生成固件灰度计划",
    description: "生成固件灰度计划，不直接下发固件。",
    inputSchema: { type: "object", required: ["selector", "target_version"], properties: { selector: stringSchema("设备 selector"), target_version: stringSchema("目标版本"), max_batch_percent: { type: "number", default: 10 } } },
    outputSchema: { type: "object", properties: { plan_id: { type: "string" }, batches: { type: "array", items: { type: "object" } } } },
    agent: { ...commonAgent, tool_name: "devices.plan_firmware_rollout", group: "devices.change-plan", display_name: "生成固件灰度计划", summary: "生成固件灰度策略", readonly: false, idempotent: true, side_effect: "low", confirm_required: false, timeout_ms: 5000 },
    examples: [{ selector: "site=shanghai-east,line=line-3", target_version: "2.8.4", max_batch_percent: 10 }]
  }),
  tool({
    name: "devices.apply_config_patch",
    method: "devices.apply_config_patch",
    group: "devices.remediation",
    display_name: "下发设备配置补丁",
    description: "对设备配置进行补丁修复，支持 dry_run 和人工确认。",
    inputSchema: { type: "object", required: ["device_id", "patch"], properties: { device_id: stringSchema("设备 ID"), patch: { type: "object", description: "配置补丁" }, dry_run: boolSchema("仅生成计划"), confirmed: boolSchema("人工确认") } },
    outputSchema: { type: "object", properties: { changed: { type: "boolean" }, before_hash: { type: "string" }, after_hash: { type: "string" } } },
    agent: { ...commonAgent, tool_name: "devices.apply_config_patch", group: "devices.remediation", display_name: "下发设备配置补丁", summary: "修复配置漂移", readonly: false, idempotent: false, side_effect: "high", confirm_required: true, timeout_ms: 10000 },
    examples: [{ device_id: "gateway-east-01", patch: { mqtt_keepalive_sec: 45 }, dry_run: true }]
  }),
  tool({
    name: "tickets.create",
    method: "tickets.create",
    group: "tickets.workflow",
    display_name: "创建运维工单",
    description: "创建告警处置工单。",
    inputSchema: { type: "object", required: ["title", "severity"], properties: { title: stringSchema("标题"), severity: { type: "string", enum: ["P1", "P2", "P3"] }, summary: stringSchema("摘要") } },
    outputSchema: { type: "object", properties: { ticket_id: { type: "string" } } },
    agent: { ...commonAgent, tool_name: "tickets.create", group: "tickets.workflow", display_name: "创建运维工单", summary: "创建处置工单", readonly: false, idempotent: false, side_effect: "low", confirm_required: false },
    examples: [{ title: "产线 3 采集延迟异常", severity: "P2" }]
  }),
  tool({
    name: "tickets.append_evidence",
    method: "tickets.append_evidence",
    group: "tickets.workflow",
    display_name: "追加工单证据",
    description: "向工单追加诊断证据、工具调用和确认记录。",
    inputSchema: { type: "object", required: ["ticket_id", "evidence"], properties: { ticket_id: stringSchema("工单 ID"), evidence: { type: "object", description: "证据对象" } } },
    outputSchema: { type: "object", properties: { appended: { type: "boolean" } } },
    agent: { ...commonAgent, tool_name: "tickets.append_evidence", group: "tickets.workflow", display_name: "追加工单证据", summary: "保存审计证据", readonly: false, idempotent: true, side_effect: "low", confirm_required: false },
    examples: [{ ticket_id: "INC-20260625-0918", evidence: { root_cause: "config drift" } }]
  }),
  tool({
    name: "production.orders.query",
    method: "production.orders.query",
    group: "business.production",
    display_name: "查询生产订单",
    description: "查询受设备异常影响的 MES 生产订单、交期和阻塞原因。",
    inputSchema: { type: "object", properties: { line: stringSchema("产线", ["line-3"]), status: stringSchema("订单状态", ["blocked"]) } },
    outputSchema: { type: "object", properties: { orders: { type: "array", items: { type: "object" } } } },
    labels: { domain: "business" },
    agent: { ...commonAgent, tool_name: "production.orders.query", group: "business.production", display_name: "查询生产订单", summary: "查询生产订单与交付风险", readonly: true, idempotent: true, side_effect: "none", confirm_required: false },
    examples: [{ line: "line-3", status: "blocked" }]
  }),
  tool({
    name: "production.order.expedite",
    method: "production.order.expedite",
    group: "business.production",
    display_name: "加急生产订单",
    description: "对受影响订单生成加急/改排计划，confirmed 后模拟写入 MES 调度。",
    inputSchema: { type: "object", required: ["order_id"], properties: { order_id: stringSchema("订单号"), dry_run: boolSchema("仅生成计划"), confirmed: boolSchema("人工确认") } },
    outputSchema: { type: "object", properties: { changed: { type: "boolean" }, plan: { type: "array", items: { type: "string" } } } },
    labels: { domain: "business" },
    agent: { ...commonAgent, tool_name: "production.order.expedite", group: "business.production", display_name: "加急生产订单", summary: "高风险订单加急处理", readonly: false, idempotent: false, side_effect: "high", confirm_required: true },
    examples: [{ order_id: "MO-20260706-3108", dry_run: true }]
  }),
  tool({
    name: "inventory.parts.query",
    method: "inventory.parts.query",
    group: "business.inventory",
    display_name: "查询备件库存",
    description: "查询 MRO 备件库存、仓库、可用数量和交付时间。",
    inputSchema: { type: "object", properties: { keyword: stringSchema("备件关键字", ["网关"]) } },
    outputSchema: { type: "object", properties: { parts: { type: "array", items: { type: "object" } } } },
    labels: { domain: "business" },
    agent: { ...commonAgent, tool_name: "inventory.parts.query", group: "business.inventory", display_name: "查询备件库存", summary: "查询维修备件库存", readonly: true, idempotent: true, side_effect: "none", confirm_required: false },
    examples: [{ keyword: "网关" }]
  }),
  tool({
    name: "inventory.parts.reserve",
    method: "inventory.parts.reserve",
    group: "business.inventory",
    display_name: "预留维修备件",
    description: "为维修工单预留备件，confirmed 后模拟写入库存系统。",
    inputSchema: { type: "object", required: ["sku"], properties: { sku: stringSchema("备件 SKU"), quantity: { type: "number", default: 1 }, dry_run: boolSchema("仅生成计划"), confirmed: boolSchema("人工确认") } },
    outputSchema: { type: "object", properties: { reservation_id: { type: "string" }, changed: { type: "boolean" } } },
    labels: { domain: "business" },
    agent: { ...commonAgent, tool_name: "inventory.parts.reserve", group: "business.inventory", display_name: "预留维修备件", summary: "高风险库存预留", readonly: false, idempotent: false, side_effect: "high", confirm_required: true },
    examples: [{ sku: "SP-GW-MQTT-01", quantity: 1, dry_run: true }]
  }),
  tool({
    name: "maintenance.work_orders.query",
    method: "maintenance.work_orders.query",
    group: "business.maintenance",
    display_name: "查询维修工单",
    description: "查询与设备事件关联的维修工单、优先级和派工状态。",
    inputSchema: { type: "object", properties: { status: stringSchema("工单状态", ["open"]) } },
    outputSchema: { type: "object", properties: { work_orders: { type: "array", items: { type: "object" } } } },
    labels: { domain: "business" },
    agent: { ...commonAgent, tool_name: "maintenance.work_orders.query", group: "business.maintenance", display_name: "查询维修工单", summary: "查询维修工单状态", readonly: true, idempotent: true, side_effect: "none", confirm_required: false },
    examples: [{ status: "open" }]
  }),
  tool({
    name: "maintenance.work_order.dispatch",
    method: "maintenance.work_order.dispatch",
    group: "business.maintenance",
    display_name: "派发维修工单",
    description: "派发维修工程师处理设备现场问题，confirmed 后模拟写入维修系统。",
    inputSchema: { type: "object", required: ["work_order_id"], properties: { work_order_id: stringSchema("维修工单号"), assignee: stringSchema("工程师"), dry_run: boolSchema("仅生成计划"), confirmed: boolSchema("人工确认") } },
    outputSchema: { type: "object", properties: { status: { type: "string" }, changed: { type: "boolean" } } },
    labels: { domain: "business" },
    agent: { ...commonAgent, tool_name: "maintenance.work_order.dispatch", group: "business.maintenance", display_name: "派发维修工单", summary: "高风险维修派工", readonly: false, idempotent: false, side_effect: "high", confirm_required: true },
    examples: [{ work_order_id: "WO-20260706-8842", dry_run: true }]
  }),
  tool({
    name: "reports.generate_incident_report",
    method: "reports.generate_incident_report",
    group: "reports.audit",
    display_name: "生成事件报告",
    description: "生成 Markdown 和 JSON 格式事件报告。",
    inputSchema: { type: "object", required: ["ticket_id"], properties: { ticket_id: stringSchema("工单 ID"), format: { type: "string", enum: ["markdown", "json"], default: "markdown" } } },
    outputSchema: { type: "object", properties: { markdown: { type: "string" }, json: { type: "object" } } },
    agent: { ...commonAgent, tool_name: "reports.generate_incident_report", group: "reports.audit", display_name: "生成事件报告", summary: "输出审计报告", readonly: true, idempotent: true, side_effect: "none", confirm_required: false },
    examples: [{ ticket_id: "INC-20260625-0918", format: "markdown" }]
  })
];

export const monitorObjects: MonitorObject[] = [
  { id: "subnet-east-line3", kind: "subnet-node", name: "东区产线 3 子网", status: "warning", labels: { site: "shanghai-east", line: "line-3", zone: "east" }, metadata: { cidr: "10.18.3.0/24", owner: "ot-network" }, relations: ["node-service-device-ingest-east"] },
  { id: "node-service-device-ingest-east", kind: "node-service", name: "device-ingest-east", status: "critical", labels: { site: "shanghai-east", line: "line-3", app: "device-ingest" }, metadata: { version: "1.7.2", p95_ms: "1480" }, relations: ["service-group-device-ingest-east", "pod-ingest-east-a", "pod-ingest-east-b"] },
  { id: "service-group-device-ingest-east", kind: "service-group", name: "device-ingest-east", status: "critical", labels: { site: "shanghai-east", line: "line-3", service_group: "device-ingest-east" }, metadata: { health_score: "62", traffic_policy: "primary-only" }, relations: ["pod-hub-east-03"] },
  { id: "pod-hub-east-03", kind: "pod-hub", name: "pod-hub-east-03", status: "warning", labels: { site: "shanghai-east", line: "line-3", hub: "east-03" }, metadata: { capacity: "72", queue_depth: "1840" }, relations: ["pod-ingest-east-a", "pod-ingest-east-b"] },
  { id: "pod-ingest-east-a", kind: "pod", name: "pod-ingest-east-a", status: "critical", labels: { site: "shanghai-east", line: "line-3", app: "device-ingest", role: "primary" }, metadata: { restarts: "0", p95_ms: "1510" }, relations: ["gateway-east-01"] },
  { id: "pod-ingest-east-b", kind: "pod", name: "pod-ingest-east-b", status: "healthy", labels: { site: "shanghai-east", line: "line-3", app: "device-ingest", role: "standby" }, metadata: { restarts: "0", p95_ms: "220" }, relations: [] }
];

export const devices: DeviceRecord[] = [
  { id: "gateway-east-01", type: "gateway", name: "东区一号边缘网关", status: "degraded", labels: { site: "shanghai-east", line: "line-3", cell: "A", criticality: "high" }, metadata: { firmware: "2.8.3", config_hash: "cfg-drift-91a", expected_config_hash: "cfg-7f2c", mqtt_session_churn: "high" }, lastSeenMs: Date.now() - 18000 },
  { id: "plc-line-3", type: "plc", name: "产线 3 主 PLC", status: "degraded", labels: { site: "shanghai-east", line: "line-3", cell: "A", criticality: "high" }, metadata: { firmware: "5.14.0", scan_cycle_ms: "38", upstream_gateway: "gateway-east-01" }, lastSeenMs: Date.now() - 21000 },
  { id: "sensor-line3-17", type: "sensor", name: "温振传感器 17", status: "offline", labels: { site: "shanghai-east", line: "line-3", cell: "B", criticality: "medium" }, metadata: { firmware: "1.3.9", upstream_gateway: "gateway-east-01" }, lastSeenMs: Date.now() - 120000 },
  { id: "camera-line3-qc", type: "camera", name: "质检相机", status: "online", labels: { site: "shanghai-east", line: "line-3", cell: "QC", criticality: "medium" }, metadata: { firmware: "4.2.1", upstream_gateway: "gateway-east-01" }, lastSeenMs: Date.now() - 6000 }
];

export function buildManifest(endpoint = "mock://ifrpc-agent-gateway"): AgentManifest {
  const groups = [...new Set(demoTools.map((t) => t.group))].map((group) => ({
    name: group,
    display_name: group.replaceAll(".", " / "),
    description: `${group} 工具组`,
    tool_count: demoTools.filter((t) => t.group === group).length
  }));
  return {
    version: "ifrpc-agent-demo/0.1.0",
    generated_at_ms: Date.now(),
    server: { name: "ifrpc-device-agent-demo", environment: "sandbox", endpoint },
    capabilities: ["tools", "resources", "prompts", "agent-manifest", "selectors", "confirmation", "audit"],
    tools: demoTools,
    groups,
    resources: [
      { uri: "ifrpc://agent/manifest", name: "Agent Manifest", mimeType: "application/json", description: "完整 Agent Manifest" },
      { uri: "ifrpc://services", name: "服务目录", mimeType: "application/json", description: "ifrpc tools/service list" },
      { uri: "ifrpc://groups/monitor.remediation", name: "高风险修复工具组", mimeType: "application/json", description: "需要确认的修复动作" },
      { uri: "ifrpc://services/devices.apply_config_patch/schema", name: "配置补丁 schema", mimeType: "application/schema+json", description: "设备配置补丁输入输出 schema" },
      { uri: "ifrpc://services/devices.apply_config_patch/examples", name: "配置补丁示例", mimeType: "application/json", description: "dry-run 与 confirmed 示例" }
    ],
    prompts: [
      { name: "call-service", description: "根据 tool schema 生成一次 ifrpc 服务调用", arguments: [{ name: "tool_name", required: true }] },
      { name: "explain-arguments", description: "解释某个服务函数的参数和风险", arguments: [{ name: "tool_name", required: true }] },
      { name: "query-tools-by-selector", description: "根据 labels/metadata selector 查询工具或监视对象" },
      { name: "diagnose-service-failure", description: "诊断 ifrpc 服务失败并建议下一步" },
      { name: "dry-run-confirmation", description: "对 confirm_required 工具生成 dry-run 与确认流程" }
    ],
    profiles: ["readonly", "developer", "operator", "admin", "ci"]
  };
}
