import type { AgentManifest, JsonObject, JsonValue, McpClient, McpToolCallResponse } from "../shared/types";
import { parseStructuredText } from "../shared/utils";
import { createDemoGateway, DemoIfRpcGateway } from "../simulator/gateway";

export class MockMcpClient implements McpClient {
  constructor(readonly gateway: DemoIfRpcGateway = createDemoGateway()) {}

  async listTools(): Promise<{ tools: JsonValue[] }> {
    return (await this.gateway.request("tools/list")) as { tools: JsonValue[] };
  }

  async callTool(name: string, args: JsonObject = {}): Promise<McpToolCallResponse> {
    return (await this.gateway.request("tools/call", { name, arguments: args })) as McpToolCallResponse;
  }

  async listResources(): Promise<{ resources: JsonValue[] }> {
    return (await this.gateway.request("resources/list")) as { resources: JsonValue[] };
  }

  async readResource(uri: string): Promise<{ contents: Array<{ uri: string; mimeType: string; text: string }> }> {
    return (await this.gateway.request("resources/read", { uri })) as { contents: Array<{ uri: string; mimeType: string; text: string }> };
  }

  async listPrompts(): Promise<{ prompts: JsonValue[] }> {
    return (await this.gateway.request("prompts/list")) as { prompts: JsonValue[] };
  }

  async getPrompt(name: string, args: JsonObject = {}): Promise<JsonValue> {
    return await this.gateway.request("prompts/get", { name, arguments: args });
  }

  async getAgentManifest(): Promise<AgentManifest> {
    const resource = await this.readResource("ifrpc://agent/manifest");
    return JSON.parse(resource.contents[0].text) as AgentManifest;
  }
}

export class HttpMcpClient implements McpClient {
  private nextId = 1;
  constructor(readonly endpoint: string) {}

  async listTools(): Promise<{ tools: JsonValue[] }> {
    return await this.request("tools/list");
  }

  async callTool(name: string, args: JsonObject = {}): Promise<McpToolCallResponse> {
    return await this.request("tools/call", { name, arguments: args });
  }

  async listResources(): Promise<{ resources: JsonValue[] }> {
    return await this.request("resources/list");
  }

  async readResource(uri: string): Promise<{ contents: Array<{ uri: string; mimeType: string; text: string }> }> {
    return await this.request("resources/read", { uri });
  }

  async listPrompts(): Promise<{ prompts: JsonValue[] }> {
    return await this.request("prompts/list");
  }

  async getPrompt(name: string, args: JsonObject = {}): Promise<JsonValue> {
    return await this.request("prompts/get", { name, arguments: args });
  }

  async getAgentManifest(): Promise<AgentManifest> {
    const resource = await this.readResource("ifrpc://agent/manifest");
    const first = resource.contents?.[0];
    if (first?.text) return parseStructuredText(first.text) as AgentManifest;
    return await this.request("__agent.manifest__");
  }

  private async request<T = JsonValue>(method: string, params: JsonObject = {}): Promise<T> {
    const response = await fetch(this.endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: this.nextId++, method, params })
    });
    if (!response.ok) throw new Error(`MCP HTTP ${response.status}: ${await response.text()}`);
    const body = await response.json();
    if (body.error) throw new Error(`MCP ${body.error.code ?? "error"}: ${body.error.message ?? JSON.stringify(body.error)}`);
    return body.result as T;
  }
}

export function createMcpClient(mode: "mock" | "live", endpoint?: string): McpClient {
  return mode === "live" ? new HttpMcpClient(endpoint ?? "http://127.0.0.1:8080/api/mcp") : new MockMcpClient();
}
