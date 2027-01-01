# 运行手册

## Docker 一键演示

```powershell
cd ifrpc-device-agent-demo
docker compose up --build -d
powershell scripts/run-compose-smoke.ps1
```

访问：

- `http://127.0.0.1:8088/`：Agent Web 控制台。
- `http://127.0.0.1:8088/business/`：native C++ root-center 业务演示页。
- `http://127.0.0.1:8088/api/agent/manifest`：真实 ifrpc Agent Manifest。
- `http://127.0.0.1:8088/api/mcp`：JSON-RPC MCP 入口。

停止：

```powershell
docker compose down
```

## 本地命令

```powershell
npm run scenario:lite -- --no-auto-confirm
npm run scenario:lite -- --auto-confirm
npm run scenario:langgraph -- --auto-confirm
npm run scenario:protocols
npm run api
npm run dev
```

## 本地 native 构建

```powershell
powershell scripts/build-native-cpp.ps1 -IFRPC_ROOT ../ifrpc
powershell scripts/build-native-c.ps1 -IFRPC_C_ROOT ../ifrpc-c
```

手动启动 root：

```powershell
./build/native-cpp/Release/ifrpc_device_system.exe --role root --port 18080
powershell scripts/curl-mcp-smoke.ps1 -BaseUrl http://127.0.0.1:18080
```

## 演示讲解顺序

1. 打开 Web 控制台，说明 Mode 为 `live` 时所有工具目录来自真实 ifrpc native 后端。
2. 观察 Manifest Catalog：ifrpc 服务函数自动变成 Agent 可理解的 tools/resources/prompts。
3. 切换 Protocol Inspector：同一服务函数可转换为 MCP、OpenAI、Anthropic、Gemini、LangGraph 工具形状。
4. 点击“回放到确认点”：Agent 自动发现、selector 查询、诊断根因、生成 dry-run。
5. 观察 Confirmation Center：解释 `confirm_required` 对高风险动作的保护。
6. 点击“确认并执行”：执行配置补丁、重建 session、切换流量、重启 pod。
7. 观察 Metrics Dashboard 和 Audit Report：展示恢复指标与审计证据。

## 常见问题

- Docker BuildKit 不支持 `additional_contexts`：使用本地 CMake 构建脚本，或升级 Docker Desktop/Compose。
- `8088` 被占用：修改 `docker-compose.yml` 的 `demo-gateway` 端口映射。
- Web 显示 MCP 连接失败：确认 `demo-gateway` 与 `ifrpc-root-center` 都 healthy，或切换 Web Mode 到 `mock`。
