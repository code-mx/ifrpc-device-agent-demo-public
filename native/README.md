# native 后端说明

`native/` 包含真实 ifrpc C++ / ifrpc-c 设备运维模拟系统。它们在 Docker Compose 中作为 live `/api/mcp` 后端运行，重点演示 ifrpc 的核心优势：**用户程序只需要编写服务函数，不需要编写协议和运行时装配代码**。

## 只写服务函数的边界

业务开发者只写这些内容：

1. 业务状态初始化：例如加载演示状态、读取端口和节点名。
2. service handler：例如 `devices.query`、`devices.apply_config_patch`、`monitor.objects.query`。
3. ifval input/output schema：用于自动生成 MCP / Agent Manifest JSON Schema。
4. `labels` / `metadata` / `agent.*` 元数据：用于 selector、分组、tool alias、风险提示和确认策略。

业务开发者不写这些内容：

- 不写 `if_dispatcher_create()` / `if_dispatcher_destroy()` 生命周期装配。
- 不写 `if_mcp_register_agent_gateway()`。
- 不写 HTTP server、socket、accept/read/write、HTTP parser。
- 不写 JSON-RPC / MCP 路由分发。
- 不写 `/api/mcp`、`/api/agent/manifest`、`/health`、`/business` 等 HTTP 入口。
- 不写 SIGINT/SIGTERM 停机循环。

这些能力由 ifrpc / ifrpc-c 框架的 `ifrpc_agent_app_run()` 与 `IFRPC_AGENT_APP_MAIN()` 自动提供。

## 目录

- `cpp-device-system/`：C++ root-center / edge，引用 `../ifrpc` 的 `ifval`、`ifrpc_core`、`ifrpc_http`。
- `c-device-edge/`：ifrpc-c edge，引用 `../ifrpc-c` 的 `ifrpc_static`。

## C++ 用户程序结构

- `src/main.cpp`：只有 `IFRPC_AGENT_APP_MAIN(&ifrpc_demo::kDemoAgentApp)`，没有框架装配逻辑。
- `src/demo_model.hpp/.cpp`：演示状态、monitor 对象、设备对象、selector 工具函数。
- `src/demo_ifrpc_services.hpp/.cpp`：业务 service handler、schema、labels/metadata/agent.* 注册、应用配置。

## C 用户程序结构

- `src/main.c`：只有 `IFRPC_AGENT_APP_MAIN(&g_c_demo_agent_app)`，没有框架装配逻辑。
- `src/c_demo_model.h/.c`：C 版演示状态和设备数据。
- `src/c_demo_ifrpc_services.h/.c`：C 版 service handler、schema、labels/metadata/agent.* 注册、应用配置。

## 构建

```powershell
powershell scripts/build-native-cpp.ps1
powershell scripts/build-native-c.ps1
```

更多说明见 `ifrpc-device-agent-demo/docs/native-ifrpc-system.md`。
