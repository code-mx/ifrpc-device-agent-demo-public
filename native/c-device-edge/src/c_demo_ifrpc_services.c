#include "c_demo_ifrpc_services.h"

#include <ifrpc/ifval/ifval.h>
#include <ifrpc/ifval/ifval_json.h>

#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct c_demo_args_t {
    char labelSelector[256];
    char metadataSelector[256];
    char kind[64];
    char status[64];
    char target[128];
    char service[128];
    int64_t limit;
    char device_id[128];
    char service_group[128];
    char target_pod[128];
    int64_t percent;
    char pod[128];
    char reason[256];
    char selector[256];
    char target_version[64];
    int64_t max_batch_percent;
    char ticket_id[128];
    char title[256];
    char severity[32];
    char format[32];
    int dry_run;
    int confirmed;
} c_demo_args_t;

typedef struct c_demo_result_t {
    char status[64];
    char message[256];
} c_demo_result_t;

IFVAL_SCHEMA_BEGIN(c_demo_args, "IfrpcCDeviceDemoArgs", c_demo_args_t)
    IFVAL_FIELD(c_demo_args_t, labelSelector, 1, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, metadataSelector, 2, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, kind, 3, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, status, 4, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, target, 5, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, service, 6, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, limit, 7, IFVAL_INT, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, device_id, 8, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, service_group, 9, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, target_pod, 10, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, percent, 11, IFVAL_INT, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, pod, 12, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, reason, 13, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, selector, 14, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, target_version, 15, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, max_batch_percent, 16, IFVAL_INT, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, ticket_id, 17, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, title, 18, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, severity, 19, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, format, 20, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, dry_run, 21, IFVAL_BOOL, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_args_t, confirmed, 22, IFVAL_BOOL, NULL, IFVAL_FIELD_OPTIONAL)
IFVAL_SCHEMA_END(c_demo_args, "IfrpcCDeviceDemoArgs", c_demo_args_t)

IFVAL_SCHEMA_BEGIN(c_demo_result, "IfrpcCDeviceDemoResult", c_demo_result_t)
    IFVAL_FIELD(c_demo_result_t, status, 1, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
    IFVAL_FIELD(c_demo_result_t, message, 2, IFVAL_STRING, NULL, IFVAL_FIELD_OPTIONAL)
IFVAL_SCHEMA_END(c_demo_result, "IfrpcCDeviceDemoResult", c_demo_result_t)

/**
 * @file c_demo_ifrpc_services.c
 * @brief ifrpc-c edge 的用户业务服务函数集合。
 *
 * handler 只处理设备、监控对象、工单和报告等业务状态；ifval schema、labels、
 * metadata、agent.* 元数据随注册进入 dispatcher；MCP tools/list、tools/call、
 * Manifest、resources/prompts 由 Agent Gateway 自动生成。HTTP listener、
 * JSON-RPC 外壳和 `/api/mcp` 路由由 ifrpc-c 框架级
 * `ifrpc_agent_http_gateway_*()` 负责，业务代码不重复实现协议入口。
 */

/**
 * @brief 创建 ifval 字符串节点。
 * @param doc ifval 文档。
 * @param s C 字符串，允许为 NULL。
 * @return 字符串节点。
 */
static ifval_t *sval(ifval_doc_t *doc, const char *s) {
    return ifval_new_string(doc, s ? s : "", s ? (uint32_t)strlen(s) : 0);
}

/**
 * @brief 设置对象字符串成员。
 * @param doc ifval 文档。
 * @param obj 目标对象。
 * @param key 字段名。
 * @param value 字段值。
 */
static void set_s(ifval_doc_t *doc, ifval_t *obj, const char *key, const char *value) {
    ifval_set_member(obj, key, sval(doc, value));
}

/**
 * @brief 读取字符串参数。
 * @param obj 参数对象。
 * @param key 参数名。
 * @param fallback 默认值。
 * @return 参数字符串或默认值。
 */
static const char *get_s(ifval_t *obj, const char *key, const char *fallback) {
    const char *s = obj ? ifval_as_string(ifval_get(obj, key), NULL) : NULL;
    return s ? s : fallback;
}

/**
 * @brief 读取布尔参数。
 * @param obj 参数对象。
 * @param key 参数名。
 * @param fallback 默认值。
 * @return 0 或 1。
 */
static int get_b(ifval_t *obj, const char *key, int fallback) {
    ifval_t *v = obj ? ifval_get(obj, key) : NULL;
    return v ? (ifval_as_bool(v, fallback) || ifval_as_int(v, 0) != 0) : fallback;
}

/**
 * @brief 将 ifrpc user_data 转换为演示状态指针。
 * @param ud 注册服务时传入的 user_data。
 * @return 演示状态指针。
 */
static c_demo_state_t *state_from(void *ud) { return (c_demo_state_t *)ud; }

/**
 * @brief 设置成功响应并记录审计计数。
 * @param ctx ifrpc 调用上下文。
 * @param state 演示状态。
 * @param result 响应结果节点。
 */
static void reply_ok(if_context_t *ctx, c_demo_state_t *state, ifval_t *result) {
    ctx->msg->result = result;
    ctx->msg->type = IF_MSG_RESPONSE;
    c_demo_state_record_audit(state);
}

/**
 * @brief 高风险操作确认拦截。
 *
 * 高风险动作使用统一的 dry_run / confirmed 约定：dry_run=true 只返回计划；
 * confirmed=true 执行状态变更；未确认时返回 confirmation_required。
 *
 * @param ctx ifrpc 调用上下文。
 * @param state 演示状态。
 * @return 1 表示已拦截且 handler 应返回；0 表示可以继续执行。
 */
static int block_unconfirmed(if_context_t *ctx, c_demo_state_t *state) {
    if (get_b(ctx->msg->params, "dry_run", 0) || get_b(ctx->msg->params, "confirmed", 0) || get_b(ctx->msg->params, "confirm", 0)) return 0;
    ctx->msg->error_code = -32001;
    strncpy(ctx->msg->error_msg, "confirmation_required", sizeof(ctx->msg->error_msg) - 1);
    ctx->msg->type = IF_MSG_RESPONSE;
    c_demo_state_record_audit(state);
    return 1;
}

/**
 * @brief 将 C KV 数组转换为 ifval object。
 * @param doc ifval 文档。
 * @param items KV 数组。
 * @param count KV 数量。
 * @return ifval object 节点。
 */
static ifval_t *kv_map(ifval_doc_t *doc, const c_demo_kv_t *items, size_t count) {
    size_t i;
    ifval_t *obj = ifval_new_object(doc);
    for (i = 0; i < count; ++i) set_s(doc, obj, items[i].key, items[i].value);
    return obj;
}

/**
 * @brief 构造统一状态响应对象。
 * @param doc ifval 文档。
 * @param state 演示状态。
 * @param status 状态字符串。
 * @param message 说明文本。
 * @return ifval object 节点。
 */
static ifval_t *status_obj(ifval_doc_t *doc, c_demo_state_t *state, const char *status, const char *message) {
    ifval_t *obj = ifval_new_object(doc);
    set_s(doc, obj, "status", status);
    set_s(doc, obj, "message", message);
    set_s(doc, obj, "node", state->node);
    set_s(doc, obj, "runtime", state->runtime);
    return obj;
}

/**
 * @brief 将 C edge 监视对象转换为 ifval object。
 * @param doc ifval 文档。
 * @param state 演示状态。
 * @param object 监视对象。
 * @return ifval object 节点。
 */
static ifval_t *object_to_ifval(ifval_doc_t *doc, c_demo_state_t *state, const c_demo_monitor_object_t *object) {
    ifval_t *obj = ifval_new_object(doc);
    set_s(doc, obj, "id", object->id);
    set_s(doc, obj, "kind", object->kind);
    set_s(doc, obj, "name", object->name);
    set_s(doc, obj, "status", c_demo_effective_status(object->status, state->remediated, "healthy"));
    set_s(doc, obj, "source", object->source);
    ifval_set_member(obj, "labels", kv_map(doc, object->labels, object->label_count));
    ifval_set_member(obj, "metadata", kv_map(doc, object->metadata, object->metadata_count));
    return obj;
}

/**
 * @brief 将 C edge 设备转换为 ifval object。
 * @param doc ifval 文档。
 * @param state 演示状态。
 * @param device 设备对象。
 * @return ifval object 节点。
 */
static ifval_t *device_to_ifval(ifval_doc_t *doc, c_demo_state_t *state, const c_demo_device_t *device) {
    ifval_t *obj = ifval_new_object(doc);
    set_s(doc, obj, "id", device->id);
    set_s(doc, obj, "type", device->type);
    set_s(doc, obj, "name", device->name);
    set_s(doc, obj, "status", c_demo_effective_status(device->status, state->remediated, "online"));
    set_s(doc, obj, "source", device->source);
    ifval_set_member(obj, "labels", kv_map(doc, device->labels, device->label_count));
    ifval_set_member(obj, "metadata", kv_map(doc, device->metadata, device->metadata_count));
    ifval_set_member(obj, "lastSeenMs", ifval_new_int(doc, 1766683800000LL));
    return obj;
}

/**
 * @brief 查询 C ABI 侧监视对象，复用 ifrpc-c selector 与 Agent Gateway 契约。
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_monitor_objects_query(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    ifval_doc_t *doc = ctx->msg->doc;
    ifval_t *result = ifval_new_object(doc);
    ifval_t *arr = ifval_new_array(doc);
    const char *kind = get_s(ctx->msg->params, "kind", "");
    const char *label_selector = get_s(ctx->msg->params, "labelSelector", "");
    const char *metadata_selector = get_s(ctx->msg->params, "metadataSelector", "");
    size_t count = 0;
    size_t i;
    const c_demo_monitor_object_t *objects = c_demo_monitor_objects(&count);
    for (i = 0; i < count; ++i) {
        if (kind[0] && strcmp(kind, objects[i].kind) != 0) continue;
        if (!c_demo_selector_matches(objects[i].labels, objects[i].label_count, label_selector)) continue;
        if (!c_demo_selector_matches(objects[i].metadata, objects[i].metadata_count, metadata_selector)) continue;
        ifval_append(arr, object_to_ifval(doc, state, &objects[i]));
    }
    ifval_set_member(result, "objects", arr);
    ifval_set_member(result, "count", ifval_new_int(doc, (int64_t)ifval_size(arr)));
    set_s(doc, result, "merged_by", state->node);
    reply_ok(ctx, state, result);
}

/**
 * @brief 查询 C edge 设备清单。
 *
 * handler 只处理业务过滤逻辑，不处理 MCP/HTTP 协议。
 *
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_devices_query(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    ifval_doc_t *doc = ctx->msg->doc;
    ifval_t *result = ifval_new_object(doc);
    ifval_t *arr = ifval_new_array(doc);
    const char *label_selector = get_s(ctx->msg->params, "labelSelector", "");
    const char *status = get_s(ctx->msg->params, "status", "");
    size_t count = 0;
    size_t i;
    const c_demo_device_t *devices = c_demo_devices(&count);
    for (i = 0; i < count; ++i) {
        if (!c_demo_selector_matches(devices[i].labels, devices[i].label_count, label_selector)) continue;
        if (status[0] && strcmp(status, devices[i].status) != 0) continue;
        ifval_append(arr, device_to_ifval(doc, state, &devices[i]));
    }
    ifval_set_member(result, "devices", arr);
    ifval_set_member(result, "count", ifval_new_int(doc, (int64_t)ifval_size(arr)));
    set_s(doc, result, "merged_by", state->node);
    reply_ok(ctx, state, result);
}

/**
 * @brief 读取 C edge 设备状态。
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_devices_get_status(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    ifval_doc_t *doc = ctx->msg->doc;
    ifval_t *result = ifval_new_object(doc);
    ifval_t *arr = ifval_new_array(doc);
    size_t count = 0;
    size_t i;
    const c_demo_device_t *devices = c_demo_devices(&count);
    for (i = 0; i < count; ++i) ifval_append(arr, device_to_ifval(doc, state, &devices[i]));
    ifval_set_member(result, "statuses", arr);
    reply_ok(ctx, state, result);
}

/**
 * @brief 查询 C edge 指标。
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_metrics_query(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    ifval_doc_t *doc = ctx->msg->doc;
    ifval_t *result = ifval_new_object(doc);
    ifval_t *arr = ifval_new_array(doc);
    ifval_t *point = ifval_new_object(doc);
    set_s(doc, point, "metric", "standby_pod_latency_ms");
    ifval_set_member(point, "before", ifval_new_int(doc, 220));
    ifval_set_member(point, "after", ifval_new_int(doc, state->remediated ? 180 : 220));
    set_s(doc, point, "source", state->node);
    ifval_append(arr, point);
    ifval_set_member(result, "series", arr);
    set_s(doc, result, "target", get_s(ctx->msg->params, "target", "device-ingest-east"));
    reply_ok(ctx, state, result);
}

/**
 * @brief 查询 C edge 调用记录。
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_call_records_query(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    ifval_doc_t *doc = ctx->msg->doc;
    ifval_t *result = ifval_new_object(doc);
    ifval_t *arr = ifval_new_array(doc);
    ifval_t *record = ifval_new_object(doc);
    set_s(doc, record, "service", "device-ingest-east-standby");
    set_s(doc, record, "method", "telemetry.ingest");
    set_s(doc, record, "code", "ok");
    set_s(doc, record, "source", state->node);
    ifval_set_member(record, "p95_ms", ifval_new_int(doc, 220));
    ifval_append(arr, record);
    ifval_set_member(result, "records", arr);
    ifval_set_member(result, "audit_count", ifval_new_int(doc, state->audit_count));
    reply_ok(ctx, state, result);
}

/**
 * @brief 诊断 C edge 设备链路。
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_devices_diagnose(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    ifval_doc_t *doc = ctx->msg->doc;
    ifval_t *result = ifval_new_object(doc);
    ifval_t *arr = ifval_new_array(doc);
    ifval_t *finding = ifval_new_object(doc);
    set_s(doc, finding, "root_cause", "standby pod is healthy; upstream gateway has config drift");
    ifval_set_member(finding, "confidence", ifval_new_real(doc, 0.72));
    ifval_append(arr, finding);
    ifval_set_member(result, "findings", arr);
    set_s(doc, result, "recommendation", "route part of ingest traffic to the ifrpc-c standby edge");
    reply_ok(ctx, state, result);
}

/**
 * @brief 下发 C edge 配置补丁。
 *
 * 高风险操作遵循 dry_run 预览、confirmed=true 后执行。
 *
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_apply_config_patch(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    int dry;
    if (block_unconfirmed(ctx, state)) return;
    dry = get_b(ctx->msg->params, "dry_run", 0);
    if (!dry) c_demo_state_mark_remediated(state);
    ifval_t *result = ifval_new_object(ctx->msg->doc);
    ifval_set_member(result, "changed", ifval_new_bool(ctx->msg->doc, dry ? 0 : 1));
    set_s(ctx->msg->doc, result, "status", dry ? "planned" : "executed");
    set_s(ctx->msg->doc, result, "message", dry ? "ifrpc-c dry-run config patch plan generated" : "ifrpc-c confirmed config patch executed");
    reply_ok(ctx, state, result);
}

/**
 * @brief 重启 C edge 设备 session。
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_restart_session(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    int dry;
    if (block_unconfirmed(ctx, state)) return;
    dry = get_b(ctx->msg->params, "dry_run", 0);
    if (!dry) c_demo_state_mark_remediated(state);
    reply_ok(ctx, state, status_obj(ctx->msg->doc, state, dry ? "planned" : "restarted", dry ? "ifrpc-c session dry-run plan generated" : "ifrpc-c session restarted"));
}

/**
 * @brief 切换 C edge standby 流量。
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_switch_traffic(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    int dry;
    if (block_unconfirmed(ctx, state)) return;
    dry = get_b(ctx->msg->params, "dry_run", 0);
    if (!dry) c_demo_state_mark_remediated(state);
    ifval_t *result = ifval_new_object(ctx->msg->doc);
    ifval_set_member(result, "changed", ifval_new_bool(ctx->msg->doc, dry ? 0 : 1));
    set_s(ctx->msg->doc, result, "status", dry ? "planned" : "executed");
    set_s(ctx->msg->doc, result, "message", dry ? "ifrpc-c traffic switch dry-run" : "ifrpc-c standby traffic enabled");
    reply_ok(ctx, state, result);
}

/**
 * @brief 重启 C edge pod。
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_restart_pod(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    int dry;
    if (block_unconfirmed(ctx, state)) return;
    dry = get_b(ctx->msg->params, "dry_run", 0);
    if (!dry) c_demo_state_mark_remediated(state);
    reply_ok(ctx, state, status_obj(ctx->msg->doc, state, dry ? "planned" : "restarted", dry ? "ifrpc-c pod restart dry-run" : "ifrpc-c pod restarted"));
}

/**
 * @brief 生成 C edge 固件灰度计划。
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_plan_firmware_rollout(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    ifval_t *result = ifval_new_object(ctx->msg->doc);
    set_s(ctx->msg->doc, result, "plan_id", "C-FW-ROLL-20260625-L3");
    set_s(ctx->msg->doc, result, "target_version", get_s(ctx->msg->params, "target_version", "2.8.4"));
    reply_ok(ctx, state, result);
}

/**
 * @brief 创建 C edge 运维工单。
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_tickets_create(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    ifval_t *result = ifval_new_object(ctx->msg->doc);
    set_s(ctx->msg->doc, result, "ticket_id", "INC-20260625-CEDGE");
    ifval_set_member(result, "created", ifval_new_bool(ctx->msg->doc, 1));
    reply_ok(ctx, state, result);
}

/**
 * @brief 追加 C edge 工单证据。
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_tickets_append_evidence(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    ifval_t *result = ifval_new_object(ctx->msg->doc);
    set_s(ctx->msg->doc, result, "ticket_id", get_s(ctx->msg->params, "ticket_id", "INC-20260625-CEDGE"));
    ifval_set_member(result, "appended", ifval_new_bool(ctx->msg->doc, 1));
    reply_ok(ctx, state, result);
}

/**
 * @brief 生成 C edge 事件报告。
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_generate_report(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    ifval_t *result = ifval_new_object(ctx->msg->doc);
    set_s(ctx->msg->doc, result, "markdown", "# ifrpc-c edge incident report\n\n- runtime: ifrpc-c\n- status: standby edge ready\n");
    reply_ok(ctx, state, result);
}

/**
 * @brief 查询 C edge 演示状态。
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_demo_state(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    ifval_t *result = status_obj(ctx->msg->doc, state, "ok", "ifrpc-c edge ready");
    ifval_set_member(result, "remediated", ifval_new_bool(ctx->msg->doc, state->remediated));
    ifval_set_member(result, "audit_count", ifval_new_int(ctx->msg->doc, state->audit_count));
    reply_ok(ctx, state, result);
}

/**
 * @brief 查询 C edge 级联拓扑。
 *
 * 级联拓扑同样通过 ifrpc 服务函数提供。框架 HTTP Gateway 的
 * `/api/cascade/nodes` 只负责调用本服务，不再在 native 程序里单独维护一份
 * HTTP 路由业务逻辑。
 *
 * @param ctx ifrpc 调用上下文。
 * @param ud 演示状态指针。
 */
static void svc_demo_cascade_nodes(if_context_t *ctx, void *ud) {
    c_demo_state_t *state = state_from(ud);
    ifval_t *result = ifval_new_object(ctx->msg->doc);
    ifval_t *children = ifval_new_array(ctx->msg->doc);
    set_s(ctx->msg->doc, result, "root", state->node);
    ifval_set_member(result, "children", children);
    reply_ok(ctx, state, result);
}

/**
 * @brief C edge 服务注册描述。
 *
 * 纯 C 示例没有 C++ lambda，因此用结构体集中描述 handler、schema 以外的
 * Agent 元数据，再由 register_one 写入 ifrpc-c dispatcher 服务目录。
 */
typedef struct c_demo_service_def {
    /** @brief dispatcher 真实方法名。 */
    const char *method;

    /** @brief Agent/Web 展示名称。 */
    const char *display;

    /** @brief 服务摘要。 */
    const char *summary;

    /** @brief Agent 分组。 */
    const char *group;

    /** @brief 副作用级别。 */
    const char *side_effect;

    /** @brief 是否只读，使用字符串便于直接写入 metadata。 */
    const char *readonly;

    /** @brief 是否幂等，使用字符串便于直接写入 metadata。 */
    const char *idempotent;

    /** @brief ifrpc 服务标志。 */
    uint32_t flags;

    /** @brief C ABI 业务 handler。 */
    if_service_fn handler;
} c_demo_service_def_t;

/**
 * @brief 将业务函数与 tool metadata 注册到 ifrpc-c dispatcher 服务目录。
 * @param dispatcher ifrpc-c dispatcher。
 * @param state 演示状态。
 * @param def 服务注册描述。
 */
static void register_one(if_dispatcher_t *dispatcher, c_demo_state_t *state, const c_demo_service_def_t *def) {
    if_service_kv_t labels[] = {
        {"site", "shanghai-east"},
        {"line", "line-3"},
        {"demo", "ifrpc-device-agent"},
        {"runtime", "ifrpc-c"}
    };
    if_service_kv_t metadata[] = {
        {"agent.tool_name", def->method},
        {"agent.group", def->group},
        {"agent.display_name", def->display},
        {"agent.summary", def->summary},
        {"agent.description", def->summary},
        {"agent.category", "device-ops"},
        {"agent.tags", "ifrpc-c,native,device,ops"},
        {"agent.readonly", def->readonly},
        {"agent.idempotent", def->idempotent},
        {"agent.side_effect", def->side_effect},
        {"agent.confirm_required", strcmp(def->side_effect, "high") == 0 ? "true" : "false"},
        {"agent.retryable", "true"},
        {"agent.timeout_ms", "8000"},
        {"agent.auth_scope", "ops:operator"},
        {"agent.owner", "ifrpc-c-native-demo"},
        {"source.runtime", state->runtime},
        {"source.node", state->node},
        {"agent.examples_json", "[{\"arguments\":{\"labelSelector\":\"site=shanghai-east,line=line-3\"}}]"}
    };
    if_service_meta_ex_t meta = {
        def->summary,
        &c_demo_args_schema,
        &c_demo_result_schema,
        def->flags,
        labels,
        (uint32_t)(sizeof(labels) / sizeof(labels[0])),
        metadata,
        (uint32_t)(sizeof(metadata) / sizeof(metadata[0]))
    };
    if_dispatcher_register_meta_ex(dispatcher, def->method, def->handler, state, &meta);
}

/**
 * @brief 注册 C edge 的全部业务服务函数。
 *
 * 用户程序只把业务 handler、schema、labels/metadata/agent.* 注册到 dispatcher。
 * dispatcher 创建、Agent Gateway MCP 注册、HTTP/MCP/JSON-RPC 路由和进程生命周期
 * 都由 ifrpc_agent_app_run() 自动完成，这里不再重复实现框架能力。
 *
 * @param dispatcher ifrpc-c dispatcher。
 * @param user_data 演示状态指针。
 * @return IF_OK 表示注册成功。
 */
int c_demo_register_services(if_dispatcher_t *dispatcher, void *user_data) {
    c_demo_state_t *state = (c_demo_state_t *)user_data;
    size_t i;
    const c_demo_service_def_t defs[] = {
        {"monitor.objects.query", "Query C edge monitor objects", "Query ifrpc-c edge pods and pod-hub objects", "monitor.inventory", "none", "true", "true", IF_SVC_FLAG_READONLY | IF_SVC_FLAG_IDEMPOTENT, svc_monitor_objects_query},
        {"monitor.metrics.query", "Query C edge metrics", "Query ifrpc-c edge metrics", "monitor.telemetry", "none", "true", "true", IF_SVC_FLAG_READONLY | IF_SVC_FLAG_IDEMPOTENT, svc_metrics_query},
        {"monitor.call_records.query", "Query C edge call records", "Query ifrpc-c call records", "monitor.telemetry", "none", "true", "true", IF_SVC_FLAG_READONLY | IF_SVC_FLAG_IDEMPOTENT, svc_call_records_query},
        {"devices.query", "Query C edge devices", "Query ifrpc-c edge devices", "devices.inventory", "none", "true", "true", IF_SVC_FLAG_READONLY | IF_SVC_FLAG_IDEMPOTENT, svc_devices_query},
        {"devices.get_status", "Read C edge device status", "Read ifrpc-c device status", "devices.telemetry", "none", "true", "true", IF_SVC_FLAG_READONLY | IF_SVC_FLAG_IDEMPOTENT, svc_devices_get_status},
        {"devices.diagnose", "Diagnose C edge devices", "Diagnose ifrpc-c edge devices", "devices.diagnosis", "none", "true", "true", IF_SVC_FLAG_READONLY | IF_SVC_FLAG_IDEMPOTENT, svc_devices_diagnose},
        {"devices.apply_config_patch", "Apply C edge config patch", "High-risk ifrpc-c config patch", "devices.remediation", "high", "false", "false", IF_SVC_FLAG_DESTRUCTIVE, svc_apply_config_patch},
        {"devices.restart_session", "Restart C edge session", "High-risk ifrpc-c session restart", "devices.remediation", "high", "false", "false", IF_SVC_FLAG_DESTRUCTIVE, svc_restart_session},
        {"monitor.service_group.switch_traffic", "Switch C edge traffic", "High-risk ifrpc-c traffic switch", "monitor.remediation", "high", "false", "false", IF_SVC_FLAG_DESTRUCTIVE, svc_switch_traffic},
        {"monitor.node_service.restart_pod", "Restart C edge pod", "High-risk ifrpc-c pod restart", "monitor.remediation", "high", "false", "false", IF_SVC_FLAG_DESTRUCTIVE, svc_restart_pod},
        {"devices.plan_firmware_rollout", "Plan C edge firmware rollout", "Generate ifrpc-c firmware rollout plan", "devices.change-plan", "low", "false", "true", IF_SVC_FLAG_IDEMPOTENT, svc_plan_firmware_rollout},
        {"tickets.create", "Create C edge ticket", "Create ifrpc-c ticket", "tickets.workflow", "low", "false", "false", 0, svc_tickets_create},
        {"tickets.append_evidence", "Append C edge ticket evidence", "Append ifrpc-c evidence", "tickets.workflow", "low", "false", "true", IF_SVC_FLAG_IDEMPOTENT, svc_tickets_append_evidence},
        {"reports.generate_incident_report", "Generate C edge report", "Generate ifrpc-c report", "reports.audit", "none", "true", "true", IF_SVC_FLAG_READONLY | IF_SVC_FLAG_IDEMPOTENT, svc_generate_report},
        {"demo.state", "Read C edge demo state", "Read ifrpc-c demo state", "demo.system", "none", "true", "true", IF_SVC_FLAG_READONLY | IF_SVC_FLAG_IDEMPOTENT, svc_demo_state},
        {"demo.cascade.nodes", "Read C edge cascade nodes", "Internal topology service for ifrpc-c HTTP Gateway", "demo.system", "none", "true", "true", IF_SVC_FLAG_READONLY | IF_SVC_FLAG_IDEMPOTENT | IF_SVC_FLAG_HIDDEN, svc_demo_cascade_nodes}
    };

    if (!dispatcher || !state) return IF_ERR_NULL;
    for (i = 0; i < sizeof(defs) / sizeof(defs[0]); ++i) register_one(dispatcher, state, &defs[i]);
    return IF_OK;
}

/**
 * @brief 初始化 ifrpc-c edge 演示应用。
 * @param argc 命令行参数数量。
 * @param argv 命令行参数数组。
 * @param gateway_cfg 框架 HTTP/Agent Gateway 配置输出。
 * @param user_data 业务状态输出指针。
 * @return IF_OK 表示初始化成功。
 */
static int c_demo_app_init(int argc,
                           char **argv,
                           ifrpc_agent_http_gateway_config_t *gateway_cfg,
                           void **user_data) {
    c_demo_state_t *state;
    int i;
    if (!gateway_cfg || !user_data) return IF_ERR_NULL;
    state = (c_demo_state_t *)calloc(1, sizeof(*state));
    if (!state) return IF_ERR_NOMEM;
    c_demo_state_init(state);
    for (i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--port") == 0 && i + 1 < argc) c_demo_state_set_port(state, atoi(argv[++i]));
    }
    gateway_cfg->port = (uint16_t)state->port;
    gateway_cfg->title = "真实 ifrpc-c 设备边缘模拟系统";
    gateway_cfg->node_name = state->node;
    gateway_cfg->runtime_name = state->runtime;
    *user_data = state;
    return IF_OK;
}

/**
 * @brief 清理 ifrpc-c edge 演示状态。
 * @param user_data c_demo_state_t 指针。
 */
static void c_demo_app_cleanup(void *user_data) {
    free(user_data);
}

/**
 * @brief ifrpc-c edge Agent App 配置。
 *
 * 该配置交给 `IFRPC_AGENT_APP_MAIN()` 或等效入口使用，框架据此启动 HTTP/MCP
 * Agent Gateway；用户代码只提供 init、cleanup 和 register 回调。
 */
const ifrpc_agent_app_config_t g_c_demo_agent_app = {
    "真实 ifrpc-c 设备边缘模拟系统",
    "ifrpc-edge-east-b-c",
    "ifrpc-c",
    18082,
    1,
    0,
    "operator",
    c_demo_app_init,
    c_demo_app_cleanup,
    c_demo_register_services
};
