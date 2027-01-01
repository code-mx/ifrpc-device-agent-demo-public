#include "c_demo_model.h"

#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/** @brief C edge 演示监视对象静态快照。 */
static const c_demo_monitor_object_t g_objects[] = {
    {"pod-hub-east-03", "pod-hub", "pod-hub-east-03", "warning", "ifrpc-edge-east-b-c",
     {{"site", "shanghai-east"}, {"line", "line-3"}, {"hub", "east-03"}}, 3,
     {{"source.runtime", "ifrpc-c"}, {"edge.role", "standby"}}, 2},
    {"pod-ingest-east-b", "pod", "pod-ingest-east-b", "healthy", "ifrpc-edge-east-b-c",
     {{"site", "shanghai-east"}, {"line", "line-3"}, {"app", "device-ingest"}, {"role", "standby"}}, 4,
     {{"source.runtime", "ifrpc-c"}, {"traffic", "35"}}, 2}
};

/** @brief C edge 演示设备静态快照。 */
static const c_demo_device_t g_devices[] = {
    {"sensor-line3-17", "sensor", "temperature-vibration-sensor-17", "offline", "ifrpc-edge-east-b-c",
     {{"site", "shanghai-east"}, {"line", "line-3"}, {"device_class", "sensor"}}, 3,
     {{"source.runtime", "ifrpc-c"}, {"firmware", "1.3.9"}}, 2},
    {"camera-line3-qc", "camera", "quality-camera", "online", "ifrpc-edge-east-b-c",
     {{"site", "shanghai-east"}, {"line", "line-3"}, {"device_class", "vision"}}, 3,
     {{"source.runtime", "ifrpc-c"}, {"firmware", "2.1.0"}}, 2}
};

/**
 * @brief 从 KV 数组读取字符串值。
 * @param items KV 数组。
 * @param count KV 数量。
 * @param key 键名。
 * @return 命中的字符串值，未命中返回 NULL。
 */
static const char *kv_get(const c_demo_kv_t *items, size_t count, const char *key) {
    size_t i;
    if (!items || !key) return NULL;
    for (i = 0; i < count; ++i) {
        if (items[i].key && strcmp(items[i].key, key) == 0) return items[i].value;
    }
    return NULL;
}

/**
 * @brief 拷贝字符串片段并去除首尾空白。
 * @param dst 输出缓冲区。
 * @param cap 输出缓冲区容量。
 * @param begin 输入起始位置。
 * @param len 输入长度。
 */
static void trim_copy(char *dst, size_t cap, const char *begin, size_t len) {
    size_t start = 0;
    size_t end = len;
    size_t n;
    if (!dst || cap == 0) return;
    while (start < len && isspace((unsigned char)begin[start])) start++;
    while (end > start && isspace((unsigned char)begin[end - 1])) end--;
    n = end - start;
    if (n >= cap) n = cap - 1;
    memcpy(dst, begin + start, n);
    dst[n] = '\0';
}

/**
 * @brief 判断单个 selector 条件是否匹配。
 * @param items KV 数组。
 * @param count KV 数量。
 * @param term 单个条件。
 * @return 1 表示匹配。
 */
static int term_matches(const c_demo_kv_t *items, size_t count, const char *term) {
    char buf[256];
    char key[128];
    char value[128];
    char *op;
    const char *actual;
    trim_copy(buf, sizeof(buf), term, strlen(term));
    if (!buf[0]) return 1;

    op = strstr(buf, "!=");
    if (op) {
        trim_copy(key, sizeof(key), buf, (size_t)(op - buf));
        trim_copy(value, sizeof(value), op + 2, strlen(op + 2));
        actual = kv_get(items, count, key);
        return !actual || strcmp(actual, value) != 0;
    }

    op = strstr(buf, "==");
    if (op) {
        trim_copy(key, sizeof(key), buf, (size_t)(op - buf));
        trim_copy(value, sizeof(value), op + 2, strlen(op + 2));
        actual = kv_get(items, count, key);
        return actual && strcmp(actual, value) == 0;
    }

    op = strchr(buf, '=');
    if (op) {
        trim_copy(key, sizeof(key), buf, (size_t)(op - buf));
        trim_copy(value, sizeof(value), op + 1, strlen(op + 1));
        actual = kv_get(items, count, key);
        return actual && strcmp(actual, value) == 0;
    }

    if (buf[0] == '!') return kv_get(items, count, buf + 1) == NULL;
    return kv_get(items, count, buf) != NULL;
}

/** @copydoc c_demo_state_init */
void c_demo_state_init(c_demo_state_t *state) {
    if (!state) return;
    state->port = 18082;
    state->remediated = 0;
    state->audit_count = 0;
    state->node = "ifrpc-edge-east-b-c";
    state->runtime = "ifrpc-c";
}

/** @copydoc c_demo_state_set_port */
void c_demo_state_set_port(c_demo_state_t *state, int port) { if (state) state->port = port; }

/** @copydoc c_demo_state_record_audit */
void c_demo_state_record_audit(c_demo_state_t *state) { if (state) state->audit_count++; }

/** @copydoc c_demo_state_mark_remediated */
void c_demo_state_mark_remediated(c_demo_state_t *state) { if (state) state->remediated = 1; }

/** @copydoc c_demo_monitor_objects */
const c_demo_monitor_object_t *c_demo_monitor_objects(size_t *count) {
    if (count) *count = sizeof(g_objects) / sizeof(g_objects[0]);
    return g_objects;
}

/** @copydoc c_demo_devices */
const c_demo_device_t *c_demo_devices(size_t *count) {
    if (count) *count = sizeof(g_devices) / sizeof(g_devices[0]);
    return g_devices;
}

/** @copydoc c_demo_effective_status */
const char *c_demo_effective_status(const char *status, int remediated, const char *healthy_value) {
    if (remediated && status && healthy_value && strcmp(status, healthy_value) != 0) return "recovering";
    return status ? status : "unknown";
}

/** @copydoc c_demo_selector_matches */
int c_demo_selector_matches(const c_demo_kv_t *items, size_t count, const char *selector) {
    const char *p;
    const char *comma;
    char term[256];
    if (!selector || !selector[0]) return 1;
    p = selector;
    while (*p) {
        comma = strchr(p, ',');
        if (!comma) comma = p + strlen(p);
        trim_copy(term, sizeof(term), p, (size_t)(comma - p));
        if (term[0] && !term_matches(items, count, term)) return 0;
        p = *comma ? comma + 1 : comma;
    }
    return 1;
}
