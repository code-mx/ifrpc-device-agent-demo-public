#ifndef C_DEMO_MODEL_H
#define C_DEMO_MODEL_H

#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

/** @brief C edge 演示对象中 labels/metadata 的最大 KV 数量。 */
#define C_DEMO_MAX_KV 6

/**
 * @brief 字符串 KV，用于 labels 和 metadata。
 */
typedef struct c_demo_kv {
    /** @brief 键名。 */
    const char *key;

    /** @brief 字符串值。 */
    const char *value;
} c_demo_kv_t;

/**
 * @brief ifrpc-c edge 暴露的 monitor-center 风格对象。
 */
typedef struct c_demo_monitor_object {
    /** @brief 对象唯一 ID。 */
    const char *id;

    /** @brief 对象类型，例如 pod 或 pod-hub。 */
    const char *kind;

    /** @brief 展示名称。 */
    const char *name;

    /** @brief 健康状态。 */
    const char *status;

    /** @brief 来源节点。 */
    const char *source;

    /** @brief 标签数组。 */
    c_demo_kv_t labels[C_DEMO_MAX_KV];

    /** @brief 标签数量。 */
    size_t label_count;

    /** @brief 元数据数组。 */
    c_demo_kv_t metadata[C_DEMO_MAX_KV];

    /** @brief 元数据数量。 */
    size_t metadata_count;
} c_demo_monitor_object_t;

/**
 * @brief ifrpc-c edge 暴露的设备业务对象。
 */
typedef struct c_demo_device {
    /** @brief 设备唯一 ID。 */
    const char *id;

    /** @brief 设备类型。 */
    const char *type;

    /** @brief 设备展示名称。 */
    const char *name;

    /** @brief 设备状态。 */
    const char *status;

    /** @brief 来源节点。 */
    const char *source;

    /** @brief 设备标签。 */
    c_demo_kv_t labels[C_DEMO_MAX_KV];

    /** @brief 标签数量。 */
    size_t label_count;

    /** @brief 设备元数据。 */
    c_demo_kv_t metadata[C_DEMO_MAX_KV];

    /** @brief 元数据数量。 */
    size_t metadata_count;
} c_demo_device_t;

/**
 * @brief C 侧边缘节点状态。
 *
 * 示例数据通过 ifrpc service handler 访问，HTTP/MCP 暴露由 ifrpc-c
 * `ifrpc_agent_http_gateway_*()` 自动完成。真实产品可在这里接入 RTOS mutex
 * 或数据库事务。
 */
typedef struct c_demo_state {
    /** @brief 框架 HTTP server 监听端口。 */
    int port;

    /** @brief 是否已经执行修复。 */
    int remediated;

    /** @brief 审计调用计数。 */
    int audit_count;

    /** @brief 当前节点名称。 */
    const char *node;

    /** @brief 当前 runtime 名称。 */
    const char *runtime;
} c_demo_state_t;

/**
 * @brief 初始化 C edge 演示状态。
 * @param state 状态指针。
 */
void c_demo_state_init(c_demo_state_t *state);

/**
 * @brief 设置 HTTP 监听端口。
 * @param state 状态指针。
 * @param port 端口号。
 */
void c_demo_state_set_port(c_demo_state_t *state, int port);

/**
 * @brief 记录一次服务调用审计。
 * @param state 状态指针。
 */
void c_demo_state_record_audit(c_demo_state_t *state);

/**
 * @brief 标记 C edge 已执行修复。
 * @param state 状态指针。
 */
void c_demo_state_mark_remediated(c_demo_state_t *state);

/**
 * @brief 获取 C edge 监视对象列表。
 * @param count 输出对象数量。
 * @return 静态对象数组。
 */
const c_demo_monitor_object_t *c_demo_monitor_objects(size_t *count);

/**
 * @brief 获取 C edge 设备列表。
 * @param count 输出设备数量。
 * @return 静态设备数组。
 */
const c_demo_device_t *c_demo_devices(size_t *count);

/**
 * @brief 根据修复状态计算展示状态。
 * @param status 原始状态。
 * @param remediated 是否已修复。
 * @param healthy_value 健康态名称。
 * @return 展示状态。
 */
const char *c_demo_effective_status(const char *status, int remediated, const char *healthy_value);

/**
 * @brief 判断 KV 数组是否满足 selector。
 * @param items KV 数组。
 * @param count KV 数量。
 * @param selector selector 表达式。
 * @return 1 表示匹配，0 表示不匹配。
 */
int c_demo_selector_matches(const c_demo_kv_t *items, size_t count, const char *selector);

#ifdef __cplusplus
}
#endif

#endif /* C_DEMO_MODEL_H */
