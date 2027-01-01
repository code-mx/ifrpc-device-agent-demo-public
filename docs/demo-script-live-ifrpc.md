# Live ifrpc 演示讲解稿

## 背景设定

上海东区工厂产线 3 在 09:18 之后出现采集延迟升高，`device-ingest-east` 服务组健康度下降，32 台传感器间歇离线。演示目标是证明 ifrpc 自动暴露服务函数后，Agent 可以完成发现、诊断、确认、修复和审计闭环。

## 演示步骤

1. **打开控制台**
   - 访问 `http://127.0.0.1:8088/`。
   - 指出 Mode 为 `Live ifrpc`，MCP Endpoint 为 `/api/mcp`，说明当前不是 TS mock。

2. **查看 Manifest Catalog**
   - 展示工具数量、分组数量、resources/prompts。
   - 指出 manifest 中的 `source.runtime=ifrpc-cpp`、`source.runtime=ifrpc-c`，说明 C++/C 服务都参与工具目录。

3. **查看业务页面**
   - 打开 `http://127.0.0.1:8088/business/`。
   - 展示 root-center、children endpoint、设备状态和级联关系。

4. **协议对比**
   - 切换 Protocol Inspector：MCP、OpenAI Tools、Anthropic、Gemini、LangGraph。
   - 说明同一个 ifrpc tool schema 被转换为多种 Agent 生态可接受的 shape。

5. **回放到确认点**
   - 点击“回放到确认点”。
   - 讲解 Agent 步骤：读取 manifest → selector 查询 `site=shanghai-east,line=line-3` → 查询 metrics/call records → 根因诊断 → dry-run。

6. **解释确认中心**
   - 展示 `devices.apply_config_patch`、`devices.restart_session`、`monitor.service_group.switch_traffic`。
   - 强调未传 `confirmed=true` 时 native Agent Gateway 返回 `confirmation_required`，不会进入真实 handler。

7. **确认执行**
   - 点击“确认并执行”。
   - 观察拓扑节点由红/橙变绿，指标曲线恢复，trace 中出现 `confirmed` 调用。

8. **审计闭环**
   - 展示 Audit Report：根因、处置动作、结果、审计调用数。
   - 说明可复制到工单或作为自动化审计附件。

## 讲解重点

- ifrpc 服务函数不是写死给某个 Agent，而是通过 metadata/schema/manifest 成为多协议工具目录。
- `labels` / `metadata` / selector 让 Agent 能按现场、产线、服务组精确筛选。
- `dry_run` + `confirm_required` 让 Agent 有参与能力，同时保持高风险操作受控。
- C++ 与 ifrpc-c 后端共用同一协议契约，便于老设备、边缘节点和新业务系统一起接入。
