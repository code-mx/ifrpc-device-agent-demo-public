import type { AgentRuntimeKind, AiProtocol, DemoConfig, McpClient, WorkflowResult } from "../shared/types";
import { runLiteScenario } from "../agent-lite/runtime";
import { runLangGraphScenario } from "../agent-ts/langgraphRuntime";

export async function runScenarioWithRuntime(options: {
  runtime: AgentRuntimeKind;
  client: McpClient;
  protocol: AiProtocol;
  autoConfirm: boolean;
  model?: DemoConfig["model"];
}): Promise<WorkflowResult> {
  if (options.runtime === "langgraph") return await runLangGraphScenario(options);
  return await runLiteScenario(options);
}
