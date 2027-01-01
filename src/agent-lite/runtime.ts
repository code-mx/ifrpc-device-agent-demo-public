import type { AiProtocol, DemoConfig, McpClient, WorkflowResult } from "../shared/types";
import { createWorkflowContext, runSequentialWorkflow } from "../agent-common/workflow";

export interface LiteRuntimeOptions {
  client: McpClient;
  protocol?: AiProtocol;
  autoConfirm?: boolean;
  model?: DemoConfig["model"];
}

export async function runLiteScenario(options: LiteRuntimeOptions): Promise<WorkflowResult> {
  const ctx = createWorkflowContext({
    runtime: "lite",
    protocol: options.protocol ?? "mcp",
    client: options.client,
    autoConfirm: options.autoConfirm ?? true,
    model: options.model
  });
  return await runSequentialWorkflow(ctx);
}
