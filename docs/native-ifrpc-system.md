# Native ifrpc C++ / C 模拟系统

`native/` 是本演示项目的真实后端。它不是 TypeScript mock，而是通过 CMake target 引用 `../ifrpc` 与 `../ifrpc-c`，使用框架提供的 dispatcher、Agent Gateway、HTTP listener、MCP、Manifest、resources/prompts 能力。

## 设计目标：用户只写服务函数

本示例刻意把用户程序压缩到 ifrpc 推荐形态：

```cpp
#include "demo_ifrpc_services.hpp"
#include "ifrpc_http.h"
IFRPC_AGENT_APP_MAIN(&ifrpc_demo::kDemoAgentApp)
```

C 版同样如此：

```c
#include "c_demo_ifrpc_services.h"
#include <ifrpc/ifrpc_http.h>
IFRPC_AGENT_APP_MAIN(&g_c_demo_agent_app)
```

`IFRPC_AGENT_APP_MAIN()` 背后调用框架 `ifrpc_agent_app_run()`，自动完成：

- 创建和销毁 dispatcher。
- 注册 Agent Gateway MCP surface。
- 启动 ifrpc HTTP listener。
- 暴露 `POST /api/mcp`、`POST /mcp`。
- 暴露 `GET /api/agent/manifest`、`GET /health`、`GET /business`。
- 将 `GET /api/demo/state`、`GET /api/cascade/nodes` 映射到 ifrpc 服务函数。
- 处理 SIGINT/SIGTERM、等待循环和资源释放。

因此 native 用户程序中没有 socket、HTTP parser、JSON-RPC switch、MCP route，也没有重复实现框架已有能力。

## 业务开发者需要写什么

以 C++ `src/demo_ifrpc_services.cpp` 为例，业务侧只关心：

1. `monitor.objects.query`、`devices.query` 等 service handler。
2. `IFVAL_SCHEMA_BEGIN/END` 定义的参数和返回值 schema。
3. `if_dispatcher_register_meta_ex()` 注册时附带的：
   - `labels`：`site=shanghai-east`、`line=line-3` 等 selector 字段。
   - `metadata`：`agent.tool_name`、`agent.group`、`agent.side_effect` 等 Agent 元数据。
   - handler 指针和业务状态指针。
4. `ifrpc_agent_app_config_t`：声明标题、默认端口、profile、初始化/清理回调、服务注册回调。

## 级联拓扑

- `ifrpc-root-center`：C++ root，端口 `18080`，Agent 默认入口。
- `ifrpc-edge-east-a`：C++ edge，端口 `18081`，模拟主采集链路。
- `ifrpc-edge-east-b-c`：ifrpc-c edge，端口 `18082`，模拟 standby pod 和 C ABI 服务。

## HTTP/MCP 入口

这些入口全部由框架提供：

- `POST /api/mcp` / `POST /mcp`：MCP JSON-RPC。
- `GET /api/agent/manifest`：Agent Manifest。
- `GET /health`：节点健康信息。
- `GET /business`：业务演示页。
- `GET /api/demo/state`：调用 ifrpc `demo.state` 服务。
- `GET /api/cascade/nodes`：调用 ifrpc `demo.cascade.nodes` 服务。

## 业务工具清单

- `monitor.objects.query`
- `monitor.metrics.query`
- `monitor.call_records.query`
- `monitor.service_group.switch_traffic`
- `monitor.node_service.restart_pod`
- `devices.query`
- `devices.get_status`
- `devices.diagnose`
- `devices.restart_session`
- `devices.plan_firmware_rollout`
- `devices.apply_config_patch`
- `tickets.create`
- `tickets.append_evidence`
- `reports.generate_incident_report`
- `demo.state`
- `demo.cascade.nodes`

高风险工具通过 `agent.side_effect=high`、`agent.confirm_required=true`、handler 内 `dry_run/confirmed` 分支演示确认流程。

## 构建与运行

```powershell
cmake -S native/cpp-device-system -B build/native-cpp -DIFRPC_ROOT=../ifrpc
cmake --build build/native-cpp --config Release -j

cmake -S native/c-device-edge -B build/native-c -DIFRPC_C_ROOT=../ifrpc-c
cmake --build build/native-c --config Release -j
```

本地运行：

```powershell
./build/native-cpp/Release/ifrpc_device_system.exe --role root --port 18080
./build/native-cpp/Release/ifrpc_device_system.exe --role edge --port 18081
./build/native-c/Release/ifrpc_c_device_edge.exe --port 18082
```
