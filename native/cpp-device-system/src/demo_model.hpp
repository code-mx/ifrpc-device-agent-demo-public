#pragma once

/**
 * @file demo_model.hpp
 * @brief native C++ 设备运维演示数据模型。
 *
 * 这些类型只描述业务状态、selector 工具和运行参数，不包含 HTTP/MCP 协议适配逻辑。
 * 这样可以清晰展示 ifrpc 用户程序“只写业务服务函数”的开发体验。
 */

#include <map>
#include <mutex>
#include <string>
#include <vector>

namespace ifrpc_demo {

/** @brief 字符串键值表，用于 labels 和 metadata。 */
using StringMap = std::map<std::string, std::string>;

/**
 * @brief 监视管理中心中的通用对象。
 */
struct MonitorObject {
    /** @brief 对象唯一 ID，例如 subnet、service-group 或 pod 名称。 */
    std::string id;

    /** @brief 对象类型：pod、subnet-node、node-service、service-group、pod-hub。 */
    std::string kind;

    /** @brief 面向运维人员展示的对象名称。 */
    std::string name;

    /** @brief 当前健康状态，例如 healthy、warning、critical。 */
    std::string status;

    /** @brief 数据来源节点，用于演示 root/edge 级联聚合。 */
    std::string source;

    /** @brief 对象标签，用于 labelSelector 精确过滤。 */
    StringMap labels;

    /** @brief 对象元数据，用于 metadataSelector 和 Agent 展示。 */
    StringMap metadata;
};

/**
 * @brief 设备业务域对象，用于演示用户业务服务也能直接变成 Agent 工具。
 */
struct DeviceRecord {
    /** @brief 设备唯一 ID。 */
    std::string id;

    /** @brief 设备类型，例如 gateway、plc、sensor、camera。 */
    std::string type;

    /** @brief 中文展示名称。 */
    std::string name;

    /** @brief 当前设备状态，例如 online、offline、degraded。 */
    std::string status;

    /** @brief 设备所属 ifrpc 节点。 */
    std::string source;

    /** @brief 设备业务标签，用于 Agent selector 查询。 */
    StringMap labels;

    /** @brief 设备诊断元数据，例如配置 hash、固件版本、上游网关。 */
    StringMap metadata;
};

/**
 * @brief native 进程运行参数，来自 compose 环境变量或 CLI。
 */
struct DemoRuntimeOptions {
    /** @brief 节点角色，root 表示聚合入口，edge 表示边缘节点。 */
    std::string role = "root";

    /** @brief 当前节点名称，会写入 Manifest source.node 元数据。 */
    std::string node = "ifrpc-root-center";

    /** @brief 当前 native runtime 名称，例如 ifrpc-cpp。 */
    std::string runtime = "ifrpc-cpp";

    /** @brief 框架内置 HTTP server 监听端口。 */
    int port = 18080;

    /** @brief root-center 级联聚合的子节点 endpoint 列表。 */
    std::vector<std::string> children;
};

/**
 * @brief 演示状态仓库。
 *
 * 真实项目中这里可以替换为数据库、监控中心 snapshot 或设备网关状态。
 * 本示例保持内存实现，但所有对外访问都通过 ifrpc 服务函数完成。
 */
class DemoState {
public:
    /**
     * @brief 重置演示状态并按节点角色生成 root/edge 视图。
     * @param options 当前进程运行参数。
     */
    void reset(const DemoRuntimeOptions &options);

    /**
     * @brief 获取运行参数快照。
     * @return 当前运行参数的线程安全拷贝。
     */
    DemoRuntimeOptions options() const;

    /**
     * @brief 获取监视对象快照。
     * @return 当前节点可见的 monitor-center 对象列表。
     */
    std::vector<MonitorObject> monitor_objects() const;

    /**
     * @brief 获取设备快照。
     * @return 当前节点可见的设备列表。
     */
    std::vector<DeviceRecord> devices() const;

    /**
     * @brief 判断演示故障是否已被修复。
     * @return true 表示高风险处置已确认执行。
     */
    bool remediated() const;

    /**
     * @brief 获取审计计数。
     * @return 通过 ifrpc 服务函数完成的调用次数。
     */
    int audit_count() const;

    /** @brief 记录一次服务调用审计事件。 */
    void record_audit();

    /** @brief 标记演示故障已进入恢复态。 */
    void mark_remediated();

private:
    /** @brief 保护演示状态的互斥锁。 */
    mutable std::mutex mutex_;

    /** @brief 当前进程运行参数。 */
    DemoRuntimeOptions options_;

    /** @brief 是否已经执行确认后的修复动作。 */
    bool remediated_ = false;

    /** @brief 简化审计计数，用于报告和 call records 演示。 */
    int audit_count_ = 0;

    /** @brief 当前节点持有的监视对象集合。 */
    std::vector<MonitorObject> objects_;

    /** @brief 当前节点持有的设备业务对象集合。 */
    std::vector<DeviceRecord> devices_;
};

/**
 * @brief 将 CLI 参数写入环境变量，便于 compose 与本地运行共用初始化逻辑。
 * @param argc 命令行参数数量。
 * @param argv 命令行参数数组。
 */
void apply_command_line_to_environment(int argc, char **argv);

/**
 * @brief 从环境变量构造运行参数。
 * @return 当前进程的角色、节点、端口和级联子节点配置。
 */
DemoRuntimeOptions runtime_options_from_environment();

/**
 * @brief selector 工具函数，支持 Kubernetes 子集语义，用于业务对象过滤。
 *
 * 支持 `key=value`、`key==value`、`key!=value`、`key in (a,b)`、
 * `key notin (a,b)`、`key`、`!key`；多个条件按 AND 匹配。
 *
 * @param items 待匹配的 labels 或 metadata KV。
 * @param selector selector 表达式，空字符串表示全部匹配。
 * @return true 表示满足 selector。
 */
bool selector_matches(const StringMap &items, const std::string &selector);

/**
 * @brief 按逗号拆分字符串并自动去除空白。
 * @param text 输入字符串。
 * @return 非空字段列表。
 */
std::vector<std::string> split_csv(const std::string &text);

/**
 * @brief 根据修复状态计算展示用健康状态。
 * @param status 原始状态。
 * @param remediated 是否已执行修复。
 * @param healthy_value 健康态名称。
 * @return 修复后将非健康状态展示为 recovering，否则返回原始状态。
 */
std::string effective_status(const std::string &status, bool remediated, const std::string &healthy_value);

} // namespace ifrpc_demo
