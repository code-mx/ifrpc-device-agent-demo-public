#ifndef C_DEMO_IFRPC_SERVICES_H
#define C_DEMO_IFRPC_SERVICES_H

#include "c_demo_model.h"
#include <ifrpc/core/if_dispatcher.h>
#include <ifrpc/ifrpc_http.h>

#ifdef __cplusplus
extern "C" {
#endif

/**
 * @brief 注册 ifrpc-c 设备运维演示服务。
 *
 * 纯 C 业务代码与 C++ 版本保持同一契约：handler 只处理设备运维业务，MCP 暴露、
 * Manifest、resources/prompts、schema 校验与 tool metadata 均交给 ifrpc-c 框架完成。
 * HTTP `/api/mcp`、`/health`、`/business` 等入口由
 * `ifrpc_agent_http_gateway_*()` 统一提供，native 代码不再编写 TCP/HTTP/JSON-RPC
 * 适配层。
 *
 * @param dispatcher ifrpc-c dispatcher。
 * @param user_data 指向 `c_demo_state_t` 的业务状态。
 * @return IF_OK 表示注册成功，其他值为 ifrpc 错误码。
 */
int c_demo_register_services(if_dispatcher_t *dispatcher, void *user_data);

/**
 * @brief ifrpc-c edge Agent App 配置。
 *
 * 应用入口把该配置交给 ifrpc-c 框架后，框架会自动执行 init、register、cleanup
 * 回调并启动内置 HTTP/MCP Agent Gateway。
 */
extern const ifrpc_agent_app_config_t g_c_demo_agent_app;

#ifdef __cplusplus
}
#endif

#endif /* C_DEMO_IFRPC_SERVICES_H */
