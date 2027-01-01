import fs from "node:fs";
import path from "node:path";
import { createMcpClient } from "../mcp/client";
import { convertAllProtocols } from "../protocols/adapters";
import { runLiteScenario } from "../agent-lite/runtime";

const root = process.cwd();
const required = ["index.html", "src/web/App.tsx", "src/web/styles.css"];
for (const file of required) {
  if (!fs.existsSync(path.join(root, file))) throw new Error(`missing ${file}`);
}
const client = createMcpClient("mock");
const manifest = await client.getAgentManifest();
const bundles = convertAllProtocols(manifest);
if (Object.keys(bundles).length !== 5) throw new Error("protocol inspector must expose five protocol views");
const result = await runLiteScenario({ client, protocol: "mcp", autoConfirm: false });
if (!result.pendingConfirmations.length) throw new Error("confirmation center should receive pending actions");
const app = fs.readFileSync(path.join(root, "src/web/App.tsx"), "utf8");
for (const marker of ["DeviceTopology", "ProtocolInspector", "ConfirmationCenter", "AuditReport"]) {
  if (!app.includes(marker)) throw new Error(`missing UI marker ${marker}`);
}
console.log(JSON.stringify({ ok: true, protocols: Object.keys(bundles), pendingConfirmations: result.pendingConfirmations.length }, null, 2));
