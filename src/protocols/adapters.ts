import type { AgentManifest, AiProtocol, IfRpcTool, JsonObject, JsonValue } from "../shared/types";

export interface ProtocolBundle {
  protocol: AiProtocol;
  generatedAt: number;
  tools: JsonValue[];
  notes: string[];
}

export function convertManifest(manifest: AgentManifest, protocol: AiProtocol): ProtocolBundle {
  switch (protocol) {
    case "mcp": return toMcpTools(manifest);
    case "openai-tools": return toOpenAiTools(manifest);
    case "anthropic-tools": return toAnthropicTools(manifest);
    case "gemini-functions": return toGeminiFunctions(manifest);
    case "langchain-tools": return toLangChainTools(manifest);
  }
}

export function convertAllProtocols(manifest: AgentManifest): Record<AiProtocol, ProtocolBundle> {
  return {
    mcp: convertManifest(manifest, "mcp"),
    "openai-tools": convertManifest(manifest, "openai-tools"),
    "anthropic-tools": convertManifest(manifest, "anthropic-tools"),
    "gemini-functions": convertManifest(manifest, "gemini-functions"),
    "langchain-tools": convertManifest(manifest, "langchain-tools")
  };
}

function toMcpTools(manifest: AgentManifest): ProtocolBundle {
  return bundle("mcp", manifest.tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: {
      title: tool.display_name,
      readOnlyHint: tool.agent.readonly,
      destructiveHint: tool.agent.side_effect === "high",
      idempotentHint: tool.agent.idempotent
    },
    ifrpc: ifrpcExtension(tool)
  })), ["MCP 是 ifrpc Agent Gateway 默认的真实执行协议。"]);
}

function toOpenAiTools(manifest: AgentManifest): ProtocolBundle {
  return bundle("openai-tools", manifest.tools.map((tool) => ({
    type: "function",
    function: {
      name: safeName(tool.name),
      description: withRisk(tool),
      parameters: tool.inputSchema
    },
    "x-ifrpc": ifrpcExtension(tool)
  })), ["OpenAI-compatible tools 使用 function.name 承载 agent.tool_name，执行时映射回 ifrpc method。"]);
}

function toAnthropicTools(manifest: AgentManifest): ProtocolBundle {
  return bundle("anthropic-tools", manifest.tools.map((tool) => ({
    name: safeName(tool.name),
    description: withRisk(tool),
    input_schema: tool.inputSchema,
    "x-ifrpc": ifrpcExtension(tool)
  })), ["Anthropic tool_use 的 input_schema 与 ifrpc inputSchema 一一对应。"]);
}

function toGeminiFunctions(manifest: AgentManifest): ProtocolBundle {
  return bundle("gemini-functions", [{
    functionDeclarations: manifest.tools.map((tool) => ({
      name: safeName(tool.name),
      description: withRisk(tool),
      parameters: geminiSchema(tool.inputSchema as JsonObject),
      "x-ifrpc": ifrpcExtension(tool)
    }))
  }], ["Gemini function declarations 使用大写 JSON Schema type，并保留 x-ifrpc 扩展。"]);
}

function toLangChainTools(manifest: AgentManifest): ProtocolBundle {
  return bundle("langchain-tools", manifest.tools.map((tool) => ({
    name: tool.name,
    description: withRisk(tool),
    schema: tool.inputSchema,
    invoke: "ToolExecutor.call(tool.name, input)",
    metadata: ifrpcExtension(tool)
  })), ["LangChain/LangGraph Tool wrapper 复用同一个 ToolExecutor，避免协议行为分叉。"]);
}

function bundle(protocol: AiProtocol, tools: JsonValue[], notes: string[]): ProtocolBundle {
  return { protocol, generatedAt: Date.now(), tools, notes };
}

function ifrpcExtension(tool: IfRpcTool): JsonObject {
  return {
    method: tool.method,
    group: tool.group,
    labels: tool.labels,
    metadata: tool.metadata,
    agent: tool.agent,
    risk: tool.risk,
    auth: tool.auth
  } as unknown as JsonObject;
}

function withRisk(tool: IfRpcTool): string {
  return `${tool.description}\n\n[ifrpc] group=${tool.group}; side_effect=${tool.agent.side_effect}; confirm_required=${tool.agent.confirm_required}`;
}

function safeName(name: string): string {
  return name.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
}

function geminiSchema(schema: JsonObject): JsonObject {
  const converted: JsonObject = { ...schema };
  if (typeof converted.type === "string") converted.type = converted.type.toUpperCase();
  if (converted.properties && typeof converted.properties === "object" && !Array.isArray(converted.properties)) {
    const next: Record<string, JsonValue> = {};
    for (const [key, value] of Object.entries(converted.properties as Record<string, JsonObject>)) next[key] = geminiSchema(value);
    converted.properties = next;
  }
  if (converted.items && typeof converted.items === "object") converted.items = geminiSchema(converted.items as JsonObject);
  return converted;
}
