# Docker Compose 一键演示

## 拓扑

`docker-compose.yml` 启动 5 个服务：

- `ifrpc-root-center`：C++ root-center，内部端口 `18080`。
- `ifrpc-edge-east-a`：C++ edge，内部端口 `18081`。
- `ifrpc-edge-east-b-c`：ifrpc-c edge，内部端口 `18082`。
- `agent-web`：Vite/React 构建后的静态 Web。
- `demo-gateway`：统一入口 nginx，暴露 `8088:80`。

Compose 使用 BuildKit `additional_contexts` 引用 sibling 仓库：

- `../ifrpc`
- `../ifrpc-c`

## 启动

```powershell
cd ifrpc-device-agent-demo
docker compose up --build -d
powershell scripts/run-compose-smoke.ps1
```

`docker/Dockerfile.web` 默认复制本地 `dist/`，以避免演示环境必须拉取 Node.js 构建镜像；若重新生成前端，请先运行 `npm install && npm run build`。

## 入口

- `http://127.0.0.1:8088/`：Agent Web。
- `http://127.0.0.1:8088/business/`：native 业务页。
- `http://127.0.0.1:8088/health`：root health。
- `http://127.0.0.1:8088/api/agent/manifest`：真实 ifrpc manifest。
- `http://127.0.0.1:8088/api/mcp`：MCP JSON-RPC。

## 验证点

```powershell
powershell scripts/curl-mcp-smoke.ps1 -BaseUrl http://127.0.0.1:8088
```

脚本会验证：

1. `/health` 正常。
2. `/api/agent/manifest` 包含 native `source.runtime` / `source.node` metadata。
3. `tools/list` 可返回真实工具目录。
4. `monitor.objects.query` selector 查询可用。
5. `devices.apply_config_patch` 未确认时返回 `confirmation_required`。
6. `confirmed=true` 后真实 handler 修改 native 状态。

## Fallback

若 Docker/BuildKit 不可用，可使用本地 CMake 构建脚本启动 native 服务，再运行 CLI live 模式。mock 模式只作为离线回放，不代表默认演示路径。
