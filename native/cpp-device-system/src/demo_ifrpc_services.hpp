#pragma once

/**
 * @file demo_ifrpc_services.hpp
 * @brief 设备运维演示系统的 ifrpc C++ 服务注册入口。
 *
 * 本头文件只暴露业务程序需要感知的 C++ Application 工厂。
 * dispatcher、HTTP Server、MCP JSON-RPC、Agent Manifest 和确认拦截均由
 * ifrpc 框架的 `ifrpc::agent::Application` 与 Agent Gateway 自动提供。
 */

#include "demo_model.hpp"
#include "if_agent_cpp.hpp"

namespace ifrpc_demo {

/**
 * @brief 获取设备运维演示应用实例。
 *
 * 调用者通常只在 `main.cpp` 中通过 `IFRPC_CPP_AGENT_APP_MAIN()` 启动该实例。
 * 业务服务函数和服务级 labels/metadata/agent.* 元数据在实现文件中集中声明，
 * 从而体现“用户程序只编写服务函数，不重复实现框架能力”的开发方式。
 *
 * @return 已配置完成的 ifrpc Agent Gateway C++ Application。
 */
ifrpc::agent::Application<DemoState> &demo_application();

} // namespace ifrpc_demo
