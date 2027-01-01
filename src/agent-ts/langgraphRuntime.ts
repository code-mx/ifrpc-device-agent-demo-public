import type { AiProtocol, DemoConfig, McpClient, WorkflowResult } from "../shared/types";
import { askLocalOllamaForReview, createWorkflowContext, diagnose, discover, execute, finish, inspectTopology, plan, runSequentialWorkflow, verifyAndReport, type WorkflowContext } from "../agent-common/workflow";

export interface LangGraphRuntimeOptions {
  client: McpClient;
  protocol?: AiProtocol;
  autoConfirm?: boolean;
  model?: DemoConfig["model"];
}

export async function runLangGraphScenario(options: LangGraphRuntimeOptions): Promise<WorkflowResult> {
  const ctx = createWorkflowContext({
    runtime: "langgraph",
    protocol: options.protocol ?? "langchain-tools",
    client: options.client,
    autoConfirm: options.autoConfirm ?? true,
    model: options.model
  });

  try {
    const { Annotation, END, START, StateGraph } = await import("@langchain/langgraph");
    const StateAnnotation = Annotation.Root({
      ctx: Annotation<WorkflowContext>({
        reducer: (_left, right) => right,
        default: () => ctx
      }),
      canExecute: Annotation<boolean>({
        reducer: (_left, right) => right,
        default: () => true
      })
    });

    const graph: any = new StateGraph(StateAnnotation)
      .addNode("discover", async (state: { ctx: WorkflowContext }) => { await discover(state.ctx); return { ctx: state.ctx }; })
      .addNode("inspect", async (state: { ctx: WorkflowContext }) => { await inspectTopology(state.ctx); return { ctx: state.ctx }; })
      .addNode("diagnose", async (state: { ctx: WorkflowContext }) => { await diagnose(state.ctx); return { ctx: state.ctx }; })
      .addNode("plan", async (state: { ctx: WorkflowContext }) => ({ ctx: state.ctx, canExecute: await plan(state.ctx) }))
      .addNode("ollamaReview", async (state: { ctx: WorkflowContext; canExecute: boolean }) => { await askLocalOllamaForReview(state.ctx); return { ctx: state.ctx, canExecute: state.canExecute }; })
      .addNode("execute", async (state: { ctx: WorkflowContext }) => { await execute(state.ctx); return { ctx: state.ctx }; })
      .addNode("verify", async (state: { ctx: WorkflowContext }) => { await verifyAndReport(state.ctx); return { ctx: state.ctx }; })
      .addEdge(START, "discover")
      .addEdge("discover", "inspect")
      .addEdge("inspect", "diagnose")
      .addEdge("diagnose", "plan")
      .addEdge("plan", "ollamaReview")
      .addConditionalEdges("ollamaReview", (state: { canExecute: boolean }) => state.canExecute ? "execute" : END)
      .addEdge("execute", "verify")
      .addEdge("verify", END);

    const app = graph.compile();
    const result = await app.invoke({ ctx, canExecute: true });
    return finish(result.ctx ?? ctx);
  } catch (error) {
    ctx.events.push({
      id: `evt-langgraph-fallback-${Date.now()}`,
      at: Date.now(),
      phase: "protocol",
      level: "warning",
      title: "LangGraph.js 运行时回退",
      detail: error instanceof Error ? error.message : String(error)
    });
    return await runSequentialWorkflow(ctx);
  }
}
