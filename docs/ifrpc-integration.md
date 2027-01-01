# ifrpc 接入说明

业务服务建议为每个可暴露给 Agent 的函数补齐：

- `agent.tool_name`：面向 Agent 的稳定名称，例如 `devices.apply_config_patch`。
- `agent.group`：分组，例如 `devices.remediation`。
- `agent.summary` / `agent.description`：让 Agent 能理解工具用途。
- `agent.side_effect`：`none|low|medium|high|unknown`。
- `agent.confirm_required`：高风险动作设为 `true`。
- `input_schema` / `output_schema`：转换为 MCP `inputSchema` 和各 AI 协议 function schema。
- `labels` / `metadata`：支持 selector 查询和 Web 分类展示。

示例工具 metadata：

```json
{
  "method": "devices.apply_config_patch",
  "agent.tool_name": "devices.apply_config_patch",
  "agent.group": "devices.remediation",
  "agent.side_effect": "high",
  "agent.confirm_required": "true",
  "labels": { "domain": "devices", "site": "shanghai-east" }
}
```

Agent 调用建议流程：

1. 读取 `ifrpc://agent/manifest` 或 `GET /api/agent/manifest`。
2. 使用 `tools/list` 建立工具目录。
3. 使用 `resources/list/read` 获取 schema、examples、group 说明。
4. 对高风险动作先传 `dry_run=true`。
5. 用户确认后再传 `confirmed=true`。
6. 将 `tool_name`、`method`、`arguments_hash`、`confirmed`、`result_code` 写入审计。

## 本项目的真实接入点

- C++ 后端调用 `if_mcp_register_agent_gateway()` 开启 Agent Gateway。
- C++ 服务用 `if_dispatcher_register_meta_ex()` 注册 labels、metadata、schema、`agent.*` 元数据。
- ifrpc-c edge 使用同名 C API 和 `ifrpc_static` target，证明 C ABI 服务也能暴露同等 MCP surface。
- Root-center 是 Agent 唯一 MCP 入口，edge 节点作为级联拓扑参与业务状态展示与 metadata 来源标识。
