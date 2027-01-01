# 写实演示剧本：上海东区产线 3 设备采集延迟异常

## 背景

2026-06-25 09:18，上海东区工厂产线 3 的设备采集链路出现异常：`device-ingest-east` 服务组健康度下降到 62，p95 延迟升至 1480ms，32 台传感器间歇离线。现场业务系统仍在运行，但质检和 PLC 数据延迟已经影响排产看板。

## 角色

- 运维值班员：负责确认高风险动作。
- ifrpc Agent：通过 Agent Gateway 自动发现服务函数、schema、resources 和 prompts。
- monitor-center：提供 pod、subnet-node、node-service、service-group、pod-hub 对象和指标。
- 设备业务服务：提供设备查询、状态读取、诊断、配置补丁、session 重建和工单能力。

## 分镜

1. Agent 读取 `ifrpc://agent/manifest`，发现 monitor、devices、tickets、reports 工具组。
2. Agent 使用 `site=shanghai-east,line=line-3` selector 查询 monitor 对象和设备清单。
3. Agent 查询 `monitor.metrics.query` 与 `monitor.call_records.query`，发现队列积压和 MQTT session churn。
4. Agent 调用 `devices.diagnose`，定位 `gateway-east-01` 配置 hash 漂移。
5. Agent 对 `devices.apply_config_patch`、`devices.restart_session`、`monitor.service_group.switch_traffic` 执行 dry-run。
6. Web Confirmation Center 展示计划和风险，值班员确认。
7. Agent 传入 `confirmed=true` 执行修复动作，并重启异常 pod。
8. Agent 复查 metrics 和设备状态，p95 延迟恢复到 210ms，服务组健康度恢复到 94。
9. Agent 创建工单并追加审计证据，生成 Markdown/JSON 报告。

## 讲解重点

- ifrpc 自动生成 Manifest 后，Agent 不需要手写每个服务函数的工具描述。
- selector 让 Agent 能精确定位某条产线、某个站点和某类对象。
- 多 AI 协议 adapter 证明同一套 ifrpc 服务目录能对接不同 Agent 生态。
- `dry_run` + `confirm_required` 将高风险操作纳入人工确认和审计闭环。
