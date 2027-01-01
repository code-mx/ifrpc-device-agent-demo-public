# 架构说明

```mermaid
flowchart LR
  subgraph Native[真实 ifrpc C++/C 模拟系统]
    R[C++ root-center\n/api/mcp]
    E1[C++ edge-east-a\nprimary ingest]
    E2[ifrpc-c edge-east-b\nstandby pod]
    R --> E1
    R --> E2
  end

  subgraph Agent[Agent 项目]
    W[React Web 控制台]
    L[Lite Agent Runtime]
    G[LangGraph.js Runtime]
    P[多协议 Adapter]
  end

  W -->|/api/mcp| R
  L --> P --> R
  G --> P --> R
  R --> M[Agent Manifest / tools / resources / prompts]
  R --> A[审计与确认策略]
```

## 组件

- `native/cpp-device-system`：C++ root-center 与 C++ edge，共用一个二进制，通过 `DEMO_ROLE` / `DEMO_NODE` / `PORT` 区分角色。
- `native/c-device-edge`：ifrpc-c C ABI edge，展示 C 项目也可以注册 Agent Gateway/MCP surface。
- `src/mcp`：MCP HTTP/mock client。live 模式调用真实 `POST /api/mcp`，mock 模式调用 TypeScript simulator。
- `src/protocols`：把 ifrpc Agent Manifest 转换为 MCP / OpenAI / Anthropic / Gemini / LangChain 形状。
- `src/agent-lite`：顺序式确定性 Agent Runtime。
- `src/agent-ts`：LangGraph.js Runtime，失败时自动回退到顺序式工作流。
- `src/web`：视觉控制台，展示拓扑、指标、协议、确认和审计。

## 安全与确认

高风险工具声明 `agent.confirm_required=true` 或 `agent.side_effect=high`。Agent Gateway 在缺少 `confirmed=true` 且不是 `dry_run=true` 时返回 `confirmation_required`，不进入真实 handler。演示流程先执行 dry-run，再由 Web Confirmation Center 触发确认执行。
