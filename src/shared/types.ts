export type JsonValue = any;
export type JsonObject = Record<string, any>;

export type AiProtocol = "mcp" | "openai-tools" | "anthropic-tools" | "gemini-functions" | "langchain-tools";
export type AgentRuntimeKind = "lite" | "langgraph";
export type DemoMode = "mock" | "live";
export type AiModelProvider = "none" | "ollama" | "openai" | "openai-compatible" | "anthropic" | "anthropic-compatible" | "gemini" | "gemini-compatible";

export interface JsonSchema {
  type?: string;
  title?: string;
  description?: string;
  required?: string[];
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  enum?: JsonValue[];
  default?: JsonValue;
  examples?: JsonValue[];
  format?: string;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  additionalProperties?: boolean | JsonSchema;
  [key: string]: JsonValue | JsonSchema | JsonSchema[] | Record<string, JsonSchema> | undefined;
}

export interface AgentHints {
  tool_name: string;
  group: string;
  display_name: string;
  summary: string;
  description?: string;
  category: string;
  tags: string[];
  readonly: boolean;
  idempotent: boolean;
  side_effect: "none" | "low" | "medium" | "high" | "unknown";
  confirm_required: boolean;
  retryable: boolean;
  timeout_ms: number;
  auth_scope: string;
  owner: string;
}

export interface IfRpcTool {
  name: string;
  method: string;
  group: string;
  display_name: string;
  description: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  labels: Record<string, string>;
  metadata: Record<string, string>;
  agent: AgentHints;
  risk: {
    level: "low" | "medium" | "high" | "unknown";
    reason: string;
  };
  auth: {
    scope: string;
    profile: string[];
  };
  examples: JsonValue[];
}

export interface AgentManifest {
  version: string;
  generated_at_ms: number;
  server: {
    name: string;
    environment: string;
    endpoint: string;
  };
  capabilities: string[];
  tools: IfRpcTool[];
  groups: Array<{ name: string; display_name: string; description: string; tool_count: number }>;
  resources: Array<{ uri: string; name: string; mimeType: string; description: string }>;
  prompts: Array<{ name: string; description: string; arguments?: Array<{ name: string; required?: boolean; description?: string }> }>;
  profiles: string[];
}

export interface McpToolCallResponse {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: JsonValue;
  isError?: boolean;
  error?: { code: string; message: string; details?: JsonValue };
}

export interface McpClient {
  listTools(): Promise<{ tools: JsonValue[] }>;
  callTool(name: string, args?: JsonObject): Promise<McpToolCallResponse>;
  listResources(): Promise<{ resources: JsonValue[] }>;
  readResource(uri: string): Promise<{ contents: Array<{ uri: string; mimeType: string; text: string }> }>;
  listPrompts(): Promise<{ prompts: JsonValue[] }>;
  getPrompt(name: string, args?: JsonObject): Promise<JsonValue>;
  getAgentManifest(): Promise<AgentManifest>;
}

export interface DemoConfig {
  mode: DemoMode;
  ifrpcMcpUrl: string;
  protocol: AiProtocol;
  runtime: AgentRuntimeKind;
  profile: string;
  requireConfirmation: boolean;
  autoConfirm: boolean;
  scenario: string;
  ui: {
    theme: string;
    animateTopology: boolean;
    showProtocolInspector: boolean;
  };
  model: {
    enabled: boolean;
    provider: AiModelProvider;
    baseUrl: string;
    model: string;
    timeoutMs: number;
    /** Optional API key for demo/proxy use. Do not commit real credentials. */
    apiKey?: string;
    /** Environment variable name that stores the API key on Node/CLI side. */
    apiKeyRef?: string;
  };
}

export interface AgentEvent {
  id: string;
  at: number;
  phase: "discover" | "inspect" | "diagnose" | "plan" | "confirm" | "execute" | "verify" | "report" | "protocol";
  level: "info" | "success" | "warning" | "danger";
  title: string;
  detail: string;
  data?: JsonValue;
}

export interface ToolCallRecord {
  id: string;
  at: number;
  runtime: AgentRuntimeKind;
  protocol: AiProtocol;
  tool_name: string;
  method: string;
  group: string;
  arguments_hash: string;
  arguments: JsonObject;
  dry_run: boolean;
  confirmed: boolean;
  duration_ms: number;
  result_code: string;
  result_preview: JsonValue;
}

export interface WorkflowResult {
  runtime: AgentRuntimeKind;
  protocol: AiProtocol;
  events: AgentEvent[];
  toolCalls: ToolCallRecord[];
  pendingConfirmations: Array<{ tool_name: string; reason: string; dryRun: JsonValue }>;
  reportMarkdown: string;
}

export interface MonitorObject {
  id: string;
  kind: "pod" | "subnet-node" | "node-service" | "service-group" | "pod-hub";
  name: string;
  status: "healthy" | "warning" | "critical" | "recovering";
  labels: Record<string, string>;
  metadata: Record<string, string>;
  relations: string[];
}

export interface DeviceRecord {
  id: string;
  type: "gateway" | "plc" | "sensor" | "camera";
  name: string;
  status: "online" | "offline" | "degraded" | "recovering";
  labels: Record<string, string>;
  metadata: Record<string, string>;
  lastSeenMs: number;
}
