# 本地 Ollama Agent 测试说明

本项目支持在无云端 Key 的情况下使用本地 Ollama 进行真实模型推理。Ollama 是统一 Agent 模型配置的一种 provider；CLI、LangGraph Runtime 与 Web Agent Chat Console 都读取同一套 `model` 配置，不再为聊天窗单独设置 URL 或模型名。

## 准备模型

```powershell
ollama list
ollama pull qwen3:4b
```

## CLI / Node 配置

```env
AI_MODEL_ENABLED=true
AI_MODEL_PROVIDER=ollama
AI_MODEL_BASE_URL=http://127.0.0.1:11434
AI_MODEL_NAME=qwen3:4b
AI_MODEL_TIMEOUT_MS=60000
```

也可以通过命令行临时覆盖：

```powershell
npm run ollama:probe -- --model qwen3:4b
npm run scenario:lite -- --mode mock --protocol mcp --auto-confirm --use-ollama --model qwen3:4b --model-timeout-ms 60000
npm run scenario:langgraph -- --mode mock --protocol langchain-tools --auto-confirm --use-ollama --model qwen3:4b --model-timeout-ms 60000
```

## Web / Docker Compose 配置

Web 构建时使用统一的 `VITE_AI_MODEL_*`：

```env
VITE_AI_MODEL_ENABLED=true
VITE_AI_MODEL_PROVIDER=ollama
VITE_AI_MODEL_BASE_URL=/api/ollama
VITE_AI_MODEL_NAME=qwen3:4b
VITE_AI_MODEL_TIMEOUT_MS=60000
```

Compose 网关会把 `/api/ollama/*` 转发到宿主机 Ollama 的 `/api/*`。启动后验证：

```powershell
docker compose up --build -d
Invoke-RestMethod http://127.0.0.1:8088/api/ollama/tags
```

打开 `http://127.0.0.1:8088/` 后点击右下角 **Agent Chat**。聊天窗会只读展示当前 provider/model/baseUrl，并使用这份配置完成工具规划与流式回答。

## live ifrpc 后端验证

```powershell
npm run scenario:lite -- --mode live --protocol mcp --mcp-url http://127.0.0.1:18080/api/mcp --auto-confirm --use-ollama --model qwen3:4b --model-timeout-ms 60000
```

预期结果：

- Agent 读取真实 ifrpc Agent Manifest。
- Ollama 审阅诊断证据和 dry-run 计划。
- 高风险工具未确认时返回 `confirmation_required`；自动确认或人工确认后才执行状态变更。

### Web 设置页

如果不想重新 build 前端，也可以在浏览器中临时覆盖模型配置：

1. 打开 `http://127.0.0.1:8088/`。
2. 点击顶部 **模型设置**。
3. Provider 选择 `Ollama`，Base URL 使用 `/api/ollama`，Model 使用 `qwen3:4b`。
4. 点击 **测试连接**，确认能返回模型列表。
5. 点击 **保存并应用**。

该配置保存在浏览器 localStorage；如需回到 `.env` / Compose 默认值，点击 **恢复 .env 默认值**。
