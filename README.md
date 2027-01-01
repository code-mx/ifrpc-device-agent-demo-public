# ifrpc 多协议设备运维 Agent 演示

> 本演示使用虚构设备与合成数据，仅改变进程内仿真状态，不连接现实设备。高风险动作需人工确认（`confirmed=true`）后执行。

本项目演示 ifrpc 开发框架自动暴露服务函数后，Agent 如何通过 Agent Gateway / MCP 深度参与智能运维和用户业务流程。

默认路径是 **live 模式**：Docker Compose 启动真实 C++/C native 模拟系统，由 ifrpc Agent Gateway 提供 `/api/mcp`、`/api/agent/manifest` 和业务页面；mock 模式仅作为离线回放 fallback。

## 核心能力

- 两套 Agent Runtime：
  - `lite`：自研轻量确定性 Agent，无需模型 Key。
  - `langgraph`：LangGraph.js 风格编排，展示开源 Agent 框架接入。
- 多 AI 协议适配：MCP、OpenAI tools、Anthropic tool_use、Gemini function calling、LangChain/LangGraph Tool。
- 真实 native ifrpc 系统：C++ root-center、C++ edge、ifrpc-c edge，以库引用方式接入 `ifrpc` 与 `ifrpc-c`（源码模式，位于本项目同级目录）。
- Web 控制台：拓扑、指标、协议视图、Manifest、工具调用 trace、确认中心和审计报告。
- 高风险动作确认：`confirm_required` 工具未传 `confirmed=true` 时返回 `confirmation_required`，不执行真实 handler。

## 代码结构

```text
ifrpc-device-agent-demo
├─ src/
│  ├─ agent-common/        # Agent 共享类型、审计、工具执行抽象
│  ├─ agent-lite/          # 自研轻量 Agent Runtime，支持确定性回放
│  ├─ agent-ts/            # LangGraph.js 风格 Agent 编排
│  ├─ cli/                 # 场景回放与协议转换 CLI
│  ├─ config/              # TypeScript 配置加载与覆盖逻辑
│  ├─ mcp/                 # ifrpc MCP client 与 live 调用通道
│  ├─ protocols/           # MCP/OpenAI/Anthropic/Gemini/LangChain adapter
│  ├─ server/              # Web 开发/演示辅助服务
│  ├─ shared/              # 前后端共享类型、场景数据、工具目录模型
│  ├─ simulator/           # mock/sandbox Agent Gateway 模拟器
│  └─ web/                 # Vite + React + Tailwind + React Flow + ECharts 控制台
├─ native/
│  ├─ cpp-device-system/   # 纯 C++ 风格 ifrpc 业务系统，使用 ifrpc::agent facade
│  └─ c-device-edge/       # ifrpc-c 边缘节点，展示 C ABI/兼容节点能力
├─ config/                 # .env.example、YAML、JSON 多配置示例
├─ scenarios/              # 中文写实演示剧本与回放步骤
├─ docker/                 # native/web/gateway Dockerfile 与 nginx 配置
├─ scripts/                # 构建、smoke、curl MCP 验证脚本
├─ docs/                   # 运行手册、Docker、native 接入、演示讲稿
└─ docker-compose.yml      # 一键启动 root-center、edge、Agent Web 与统一入口
```

### cpp-device-system 风格约定

`native/cpp-device-system` 用于展示“ifrpc 用户程序只写 C++ 服务函数”的优势：

- 使用 `ifrpc::agent::Application<DemoState>` 启动框架内置 HTTP/MCP Agent Gateway。
- 使用 `ifrpc::agent::ServiceRegistry` 注册普通业务服务函数。
- 使用 `ifrpc::agent::ServiceCall` 读取参数、构造响应和返回错误。
- 使用 `ifrpc::agent::ServiceMetaBuilder` 声明 labels、metadata、`agent.*` 元数据和风险提示。
- 用户程序不实现 dispatcher callback、HTTP Server、MCP 路由、JSON-RPC 解析或 Agent Manifest 生成逻辑。

## 总体架构图

```mermaid
flowchart LR
    User["演示人员 / 运维人员"] --> Web["Agent Web 控制台<br/>React + Vite"]
    Web --> Inspector["Protocol Inspector<br/>MCP / OpenAI / Anthropic / Gemini / LangGraph"]
    Web --> Runtime["Agent Runtime<br/>lite 或 LangGraph"]
    Runtime --> Adapters["多协议 Adapter"]
    Adapters --> MCP["ifrpc MCP Client"]
    MCP --> Gateway["ifrpc Agent Gateway<br/>/api/mcp + /api/agent/manifest"]

    Gateway --> Dispatcher["ifrpc Dispatcher<br/>统一服务目录"]
    Dispatcher --> Tools["业务服务函数<br/>monitor.* / devices.* / tickets.* / reports.*"]
    Dispatcher --> Manifest["自动生成<br/>Tools / Manifest / Resources / Prompts"]

    Tools --> State["设备运维业务状态<br/>DemoState / Monitor Objects / Device Records"]
    Runtime --> Audit["Audit Trail<br/>工具调用、确认、证据、报告"]
    Web --> Audit
```

## Docker Compose 部署图

```mermaid
flowchart TB
    Browser["浏览器<br/>http://127.0.0.1:8088"] --> Nginx["demo-gateway<br/>Nginx 统一入口 :8088"]

    Nginx --> AgentWeb["agent-web<br/>静态 Web 控制台"]
    Nginx --> Root["ifrpc-root-center<br/>C++ root :18080"]
    Nginx --> Business["/business/<br/>Native 业务页面"]
    Nginx --> MCPApi["/api/mcp<br/>/api/agent/manifest"]

    MCPApi --> Root
    Root --> EdgeCpp["ifrpc-edge-east-a<br/>C++ edge :18081"]
    Root --> EdgeC["ifrpc-edge-east-b-c<br/>ifrpc-c edge :18082"]

    EdgeCpp --> CppLib["引用 ../ifrpc<br/>ifrpc_core + ifrpc_http + ifval"]
    EdgeC --> CLib["引用 ../ifrpc-c<br/>ifrpc_static"]

    Root --> RootTools["聚合工具目录<br/>selector 查询 / metrics / call records"]
    EdgeCpp --> CppTools["产线 3 主采集链路<br/>设备状态 / 配置修复 / session 重启"]
    EdgeC --> CTools["standby pod / 兼容 C ABI 服务"]
```

## ifrpc 与 Agent 联动开发流程

```mermaid
sequenceDiagram
    participant Dev as 业务开发者
    participant Ifrpc as ifrpc C++/C 服务
    participant Gateway as Agent Gateway
    participant Agent as Agent Runtime
    participant UI as Web 控制台

    Dev->>Ifrpc: 1. 编写普通业务服务函数
    Dev->>Ifrpc: 2. 使用 labels/metadata/agent.* 声明能力、分组、风险
    Dev->>Ifrpc: 3. 启动 ifrpc Agent Gateway
    Gateway->>Gateway: 4. 自动生成 tools/list、Manifest、resources、prompts
    Agent->>Gateway: 5. 读取 /api/agent/manifest 或 MCP tools/list
    Agent->>Gateway: 6. selector 查询目标对象与可用工具
    Agent->>Gateway: 7. tools/call 执行只读诊断或 dry-run 计划
    Gateway->>Agent: 8. 高风险动作返回 confirmation_required
    UI->>Gateway: 9. 人工确认 confirmed=true
    Gateway->>Ifrpc: 10. 调用同一个普通业务服务函数
    Ifrpc->>Gateway: 11. 返回业务结果与审计信息
    Agent->>UI: 12. 输出恢复验证与事件报告
```

推荐开发步骤：

1. **定义业务服务函数**：按领域命名，例如 `devices.get_status`、`devices.apply_config_patch`、`tickets.create`。
2. **声明 Agent 友好元数据**：使用 `agent.tool_name`、`agent.group`、`agent.summary`、`agent.side_effect`、`agent.confirm_required` 等描述工具意图和风险。
3. **设置 labels / metadata**：例如 `site=shanghai-east`、`line=line-3`、`runtime=ifrpc-cpp`，便于 selector 查询和 Web 分类展示。
4. **启用 Agent Gateway**：C++ 示例中通过 `ifrpc::agent::Application<DemoState>` 自动启动；C 示例中通过 ifrpc-c 对应入口启用。
5. **Agent 发现工具**：Agent 读取 MCP `tools/list` 或 `GET /api/agent/manifest`，生成可调用工具目录。
6. **Agent 诊断与计划**：先调用只读工具查询对象、指标和调用记录，再对高风险工具执行 `dry_run=true`。
7. **人工确认执行**：Web Confirmation Center 展示风险、计划和证据，确认后调用时带 `confirmed=true`。
8. **审计闭环**：Agent 复查 heartbeat、在线率、p95 latency、service-group health，并生成工单和事件报告。

## 一键 Docker 演示

### 镜像模式（镜像仅随商业交付/定向提供，公开发布待决策）

```powershell
cd ifrpc-device-agent-demo
docker compose -f docker-compose.public.yml up -d
# 打开 http://127.0.0.1:8088/
```

### 源码模式（需要 ifrpc / ifrpc-c SDK 与本项目同级；SDK 随商业许可提供）

```powershell
cd ifrpc-device-agent-demo
docker compose up --build -d
powershell scripts/run-compose-smoke.ps1
```

说明：Web 镜像默认复制当前 `dist/`；如需重新生成前端资源，先运行：

```powershell
npm install
npm run build
```

入口：

- Agent Web 控制台：<http://127.0.0.1:8088/>
- Native 业务演示页：<http://127.0.0.1:8088/business/>
- Root MCP endpoint：<http://127.0.0.1:8088/api/mcp>
- Root Manifest：<http://127.0.0.1:8088/api/agent/manifest>

停止：

```powershell
docker compose down
```

## 本地开发与测试

```powershell
npm install
npm run build
npm test
npm run scenario:lite
npm run scenario:langgraph
npm run scenario:protocols
npm run web:smoke
npm run dev
```

构建真实 native 后端：

```powershell
powershell scripts/build-native-cpp.ps1 -IFRPC_ROOT ../ifrpc
powershell scripts/build-native-c.ps1 -IFRPC_C_ROOT ../ifrpc-c
```

连接 live ifrpc：

```powershell
npm run scenario:lite -- --mode live --protocol mcp --mcp-url http://127.0.0.1:8088/api/mcp --auto-confirm
npm run scenario:langgraph -- --mode live --protocol openai-tools --mcp-url http://127.0.0.1:8088/api/mcp --auto-confirm
```

## 配置优先级

```text
CLI 参数 > Web 临时设置 > 环境变量 > config/demo.yaml / config/demo.json > 内置默认值
```

参考：`config/.env.example`。

## 文档

- `docs/native-ifrpc-system.md`：C++/C native 后端设计和库引用方式。
- `docs/docker-compose-demo.md`：一键启动、端口、故障排查。
- `docs/demo-script-live-ifrpc.md`：面向演示人员的逐步讲解稿。
- `docs/ifrpc-integration.md`：业务服务如何声明 Agent metadata、schema、确认策略。
- `docs/runbook.md`：常用命令和演示 runbook。

## 统一 Agent 大模型配置

Agent Runtime 与右下角 `Agent Chat Console` 共用同一份模型配置，聊天窗只读展示当前 provider、model、baseUrl 与 Key 状态，不再单独提供 Ollama URL 或模型输入框。

常用配置：

```env
AI_MODEL_ENABLED=true
AI_MODEL_PROVIDER=ollama
AI_MODEL_BASE_URL=http://127.0.0.1:11434
AI_MODEL_NAME=qwen3:4b
AI_MODEL_API_KEY=
AI_MODEL_API_KEY_REF=AI_MODEL_API_KEY
AI_MODEL_TIMEOUT_MS=60000

VITE_AI_MODEL_ENABLED=true
VITE_AI_MODEL_PROVIDER=ollama
VITE_AI_MODEL_BASE_URL=/api/ollama
VITE_AI_MODEL_NAME=qwen3:4b
VITE_AI_MODEL_API_KEY=
VITE_AI_MODEL_TIMEOUT_MS=60000
```

支持 `ollama`、`openai` / `openai-compatible`、`anthropic` / `anthropic-compatible`、`gemini` / `gemini-compatible`。生产 Key 不应写入 `VITE_*` 前端变量；如需对接 OpenAI 或 Claude，建议使用企业网关或本地代理保存 Key，前端只配置代理后的 `baseUrl`。

更多说明见 `docs/agent-chat-demo.md` 与 `docs/ollama-local-agent-test.md`。

### Web 可视化模型设置

Web 控制台顶部提供 **模型设置** 入口，`Config Panel` 中也提供 **打开模型设置** 按钮。该页面可配置 provider、baseUrl、model、apiKey、apiKeyRef 和 timeout，并保存到浏览器 localStorage，立即供 Agent Chat Console 使用。

`.env` / `VITE_AI_MODEL_*` 方法仍然保留，作为默认配置和 Docker/CI 配置入口；Web 设置页只做浏览器侧临时覆盖，点击“恢复 .env 默认值”即可清除覆盖。

## 作者与合作

张腾飞 · 21 年 C++ 全链条架构师（驱动层→应用层→工程工具链）。
ifrpc 1.0 被科研院所采购为基础开发框架；提供框架按项目授权、Studio 工具链、交付包+年维护三档商业合作。

- 商业试用 / 许可 / 定制：x_ing@qq.com ｜ +86 13831867537（微信同号）
- 演示视频与更多材料：见总览仓库 [ifrpc-agent-demos](https://github.com/code-mx/ifrpc-agent-demos)
