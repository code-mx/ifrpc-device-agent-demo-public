import { createMcpClient } from "../mcp/client";
import { convertAllProtocols } from "../protocols/adapters";

const client = createMcpClient("mock");
const manifest = await client.getAgentManifest();
const bundles = convertAllProtocols(manifest);
console.log(JSON.stringify(Object.fromEntries(Object.entries(bundles).map(([protocol, bundle]) => [protocol, {
  tool_count: bundle.tools.length,
  first_tool: bundle.tools[0],
  notes: bundle.notes
}])), null, 2));
