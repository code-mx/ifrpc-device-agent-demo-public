#include "demo_ifrpc_services.hpp"

/**
 * @file main.cpp
 * @brief ifrpc C++ 设备运维演示程序入口。
 *
 * 入口同样交给 ifrpc C++ Agent Gateway facade：这里没有 dispatcher 生命周期、
 * HTTP Server、MCP 路由、JSON-RPC 解析或信号处理代码。用户程序只声明并启动
 * 一个 `ifrpc::agent::Application`，服务函数集中在 `demo_ifrpc_services.cpp`。
 */
IFRPC_CPP_AGENT_APP_MAIN(ifrpc_demo::demo_application())
