#include "c_demo_ifrpc_services.h"

#include <ifrpc/ifrpc_http.h>

/**
 * @file main.c
 * @brief ifrpc-c edge 演示程序入口。
 *
 * 用户程序入口也交给 ifrpc-c 框架：这里没有 dispatcher 生命周期、HTTP server、
 * MCP/JSON-RPC 路由或信号处理。业务开发者只需要在 c_demo_ifrpc_services.c
 * 中编写 service handler，并声明 schema、labels、metadata、agent.* 元数据。
 */
IFRPC_AGENT_APP_MAIN(&g_c_demo_agent_app)
