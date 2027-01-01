import express from "express";
import { createMcpClient } from "../mcp/client";
import { runScenarioWithRuntime } from "../agent-common/runtimeFactory";
import { convertAllProtocols } from "../protocols/adapters";
import { loadDemoConfig } from "../config/loadConfig";
import type { AgentRuntimeKind, AiProtocol, DemoMode, WorkflowResult } from "../shared/types";

const app = express();
app.use(express.json({ limit: "2mb" }));
const runs = new Map<string, WorkflowResult>();

function configFromRequest(reqMode?: DemoMode, reqUrl?: string) {
  return loadDemoConfig({ cwd: process.cwd(), webOverride: { mode: reqMode, ifrpcMcpUrl: reqUrl } });
}

function clientFromRequest(reqMode?: DemoMode, reqUrl?: string) {
  const config = configFromRequest(reqMode, reqUrl);
  return createMcpClient(config.mode, config.ifrpcMcpUrl);
}

app.get("/api/demo/manifest", async (req, res) => {
  const client = clientFromRequest(req.query.mode as DemoMode | undefined, req.query.mcpUrl as string | undefined);
  res.json(await client.getAgentManifest());
});

app.get("/api/demo/protocols", async (req, res) => {
  const client = clientFromRequest(req.query.mode as DemoMode | undefined, req.query.mcpUrl as string | undefined);
  res.json(convertAllProtocols(await client.getAgentManifest()));
});

app.post("/api/demo/runs", async (req, res) => {
  const runtime = (req.body.runtime ?? "lite") as AgentRuntimeKind;
  const protocol = (req.body.protocol ?? "mcp") as AiProtocol;
  const autoConfirm = Boolean(req.body.autoConfirm);
  const config = configFromRequest(req.body.mode as DemoMode | undefined, req.body.mcpUrl as string | undefined);
  const client = createMcpClient(config.mode, config.ifrpcMcpUrl);
  const result = await runScenarioWithRuntime({ runtime, protocol, client, autoConfirm, model: req.body.model ?? config.model });
  const id = `run-${Date.now().toString(36)}`;
  runs.set(id, result);
  res.json({ id, result });
});

app.post("/api/demo/runs/:id/confirm", async (req, res) => {
  const runtime = (req.body.runtime ?? runs.get(req.params.id)?.runtime ?? "lite") as AgentRuntimeKind;
  const protocol = (req.body.protocol ?? runs.get(req.params.id)?.protocol ?? "mcp") as AiProtocol;
  const config = configFromRequest(req.body.mode as DemoMode | undefined, req.body.mcpUrl as string | undefined);
  const client = createMcpClient(config.mode, config.ifrpcMcpUrl);
  const result = await runScenarioWithRuntime({ runtime, protocol, client, autoConfirm: true, model: req.body.model ?? config.model });
  runs.set(req.params.id, result);
  res.json({ id: req.params.id, result });
});

app.get("/api/demo/runs/:id/events", (req, res) => res.json(runs.get(req.params.id)?.events ?? []));
app.get("/api/demo/runs/:id/audit", (req, res) => res.json(runs.get(req.params.id)?.toolCalls ?? []));

const port = Number(process.env.PORT ?? 8787);
app.listen(port, "127.0.0.1", () => console.log(`ifrpc device agent demo api: http://127.0.0.1:${port}`));
