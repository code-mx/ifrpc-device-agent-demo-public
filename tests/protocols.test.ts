import { describe, expect, it } from "vitest";
import { MockMcpClient } from "../src/mcp/client";
import { convertAllProtocols, convertManifest } from "../src/protocols/adapters";

describe("protocol adapters", () => {
  it("converts ifrpc manifest to five AI protocol shapes", async () => {
    const manifest = await new MockMcpClient().getAgentManifest();
    const bundles = convertAllProtocols(manifest);
    expect(Object.keys(bundles)).toEqual(["mcp", "openai-tools", "anthropic-tools", "gemini-functions", "langchain-tools"]);
    expect(bundles.mcp.tools.length).toBe(manifest.tools.length);
    expect(JSON.stringify(bundles["openai-tools"].tools[0])).toContain("x-ifrpc");
    expect(JSON.stringify(convertManifest(manifest, "gemini-functions").tools[0])).toContain("functionDeclarations");
  });
});
