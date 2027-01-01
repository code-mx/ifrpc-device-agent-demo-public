# Agent Chat Console 真实模型对话演示

`Agent Chat Console` 用于演示运维人员如何用自然语言驱动 ifrpc Agent Gateway 暴露的真实业务工具。当前版本不再使用关键词 mock：浏览器会调用统一配置的大模型，让模型根据用户问题和 Agent Manifest 规划工具调用，前端再执行真实 ifrpc MCP `tools/call`，最后把工具结果交给同一个模型流式生成回答。

## 统一模型配置

Agent Chat Console **不提供独立的 Ollama URL / Model 输入框**，而是复用项目统一的 Agent 模型配置：

```env
VITE_AI_MODEL_ENABLED=true
VITE_AI_MODEL_PROVIDER=ollama
VITE_AI_MODEL_BASE_URL=/api/ollama
VITE_AI_MODEL_NAME=qwen3:4b
VITE_AI_MODEL_TIMEOUT_MS=60000
```

支持的 provider：

- `ollama`：本地 Ollama，默认通过 Docker 网关代理到宿主机 `http://host.docker.internal:11434/api/*`。
- `openai` / `openai-compatible`：OpenAI Chat Completions 兼容接口。
- `anthropic` / `anthropic-compatible`：Anthropic Claude Messages API 兼容接口。
- `gemini` / `gemini-compatible`：按 OpenAI-compatible gateway 形状接入，适合通过统一代理暴露 Gemini。

> 注意：浏览器端 `VITE_*` 变量会进入前端包。演示环境可以使用本地 Ollama；如需 OpenAI/Claude 真实 Key，建议放在受控网关或本地代理中，不要把生产 Key 写入 `VITE_AI_MODEL_API_KEY`。

CLI / Node 侧使用同名非 `VITE_` 配置：

```env
AI_MODEL_ENABLED=true
AI_MODEL_PROVIDER=ollama
AI_MODEL_BASE_URL=http://127.0.0.1:11434
AI_MODEL_NAME=qwen3:4b
AI_MODEL_API_KEY=
AI_MODEL_API_KEY_REF=AI_MODEL_API_KEY
AI_MODEL_TIMEOUT_MS=60000
```

也支持常见别名：`OPENAI_API_KEY`、`OPENAI_BASE_URL`、`OPENAI_MODEL`、`ANTHROPIC_API_KEY`、`ANTHROPIC_BASE_URL`、`ANTHROPIC_MODEL`。优先级仍为：CLI > Web 临时设置 > 环境变量 > YAML/JSON > 默认值。

## 入口

启动 Docker Compose 后打开：

```text
http://127.0.0.1:8088/
```

右下角浮动的 **Agent Chat** 即为对话入口。聊天窗顶部只读展示当前模型协议、模型名、Base URL 与 Key 配置状态，确保它与 Agent Runtime 使用同一份配置。

## 支持的演示话术

可以直接点击快捷按钮，也可以手工输入类似问题：

- `当前 ifrpc 暴露了哪些 Agent 工具？`
- `帮我查看上海东区产线 3 的异常范围`
- `诊断根因并给出证据`
- `生成 dry-run 处置计划`
- `确认执行修复`
- `生成审计报告`
- `查询受影响生产订单和交期`
- `查询网关备件库存并预留`
- `查询维修工单并安排工程师派工`

## 对话到工具调用的映射

| 对话意图 | ifrpc MCP 工具 |
| --- | --- |
| 查询工具目录 | `GET /api/agent/manifest` |
| 查询异常范围 | `monitor.objects.query`、`devices.query` |
| 根因诊断 | `monitor.metrics.query`、`devices.get_status`、`devices.diagnose` |
| dry-run 计划 | `devices.apply_config_patch`、`devices.restart_session`、`monitor.service_group.switch_traffic`，均带 `dry_run=true` |
| 确认修复 | 上述高风险工具带 `confirmed=true` 执行 |
| 审计闭环 | `tickets.create`、`reports.generate_incident_report` |
| 生产订单查询 | `production.orders.query` |
| 生产订单处理 | `production.order.expedite`，dry-run 后可带 `confirmed=true` 模拟写入 MES |
| 备件库存查询 | `inventory.parts.query` |
| 备件预留处理 | `inventory.parts.reserve`，dry-run 后可带 `confirmed=true` 模拟写入库存系统 |
| 维修工单查询 | `maintenance.work_orders.query` |
| 维修派工处理 | `maintenance.work_order.dispatch`，dry-run 后可带 `confirmed=true` 模拟写入维修系统 |

## 本地 Ollama 代理

Docker Compose 网关会把：

```text
http://127.0.0.1:8088/api/ollama/*
```

代理到宿主机：

```text
http://host.docker.internal:11434/api/*
```

因此浏览器不需要直接跨域访问 `127.0.0.1:11434`。验证代理：

```powershell
Invoke-RestMethod http://127.0.0.1:8088/api/ollama/tags
```

## Web 可视化设置页

除 `.env` / `VITE_AI_MODEL_*` 外，Web 控制台还提供可视化模型设置页：

1. 打开 `http://127.0.0.1:8088/`。
2. 点击顶部控制区的 **模型设置**，或在 `Config Panel` 点击 **打开模型设置**。
3. 设置 `Provider`、`Base URL`、`Model`、`API Key`、`Timeout`。
4. 点击 **测试连接** 可验证 Ollama `/tags` 代理。
5. 点击 **保存并应用** 后，配置写入浏览器 `localStorage`，立即影响 Agent Chat Console。
6. 点击 **恢复 .env 默认值** 会删除 Web 覆盖，重新使用 `.env` / `VITE_AI_MODEL_*` 构建时配置。

优先级：Web 设置页 localStorage 覆盖 `.env` 默认值；`.env` 方法仍然保留，适合 Docker Compose、CI 和标准演示包。
