import { describe, expect, it } from "vitest";
import { MockMcpClient } from "../src/mcp/client";
import { runLiteScenario } from "../src/agent-lite/runtime";
import { runLangGraphScenario } from "../src/agent-ts/langgraphRuntime";

describe("agent workflows", () => {
  it("lite runtime stops at confirmation when autoConfirm is false", async () => {
    const result = await runLiteScenario({ client: new MockMcpClient(), protocol: "mcp", autoConfirm: false });
    expect(result.pendingConfirmations.length).toBeGreaterThan(0);
    expect(result.toolCalls.some((call) => call.result_code === "confirmation_required")).toBe(true);
  });

  it("lite runtime executes confirmed remediation", async () => {
    const result = await runLiteScenario({ client: new MockMcpClient(), protocol: "mcp", autoConfirm: true });
    expect(result.pendingConfirmations).toHaveLength(0);
    expect(result.toolCalls.some((call) => call.confirmed && call.result_code === "ok")).toBe(true);
    expect(result.reportMarkdown).toContain("事件报告");
  });

  it("langgraph runtime produces comparable audit fields", async () => {
    const result = await runLangGraphScenario({ client: new MockMcpClient(), protocol: "langchain-tools", autoConfirm: true });
    expect(result.runtime).toBe("langgraph");
    expect(result.toolCalls.some((call) => call.confirmed)).toBe(true);
  });
});
