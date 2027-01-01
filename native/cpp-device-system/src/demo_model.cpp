#include "demo_model.hpp"

/**
 * @file demo_model.cpp
 * @brief native C++ 设备运维演示数据模型实现。
 */

#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <sstream>

#ifdef _WIN32
#include <cstdlib>
#endif

namespace ifrpc_demo {
namespace {

/**
 * @brief 读取环境变量，缺失时返回默认值。
 * @param key 环境变量名。
 * @param fallback 默认值。
 * @return 环境变量值或默认值。
 */
const char *env_or(const char *key, const char *fallback) {
    const char *value = std::getenv(key);
    return value && *value ? value : fallback;
}

/**
 * @brief 去除字符串首尾空白。
 * @param value 输入字符串。
 * @return 去除空白后的字符串。
 */
std::string trim(std::string value) {
    auto not_space = [](unsigned char c) { return !std::isspace(c); };
    value.erase(value.begin(), std::find_if(value.begin(), value.end(), not_space));
    value.erase(std::find_if(value.rbegin(), value.rend(), not_space).base(), value.end());
    return value;
}

/**
 * @brief 用初始化列表构造 StringMap。
 * @param items KV 初始化列表。
 * @return 构造后的 map。
 */
StringMap map_of(std::initializer_list<std::pair<const std::string, std::string>> items) {
    return StringMap(items);
}

/**
 * @brief 拆分 selector 条件。
 *
 * 逗号在括号内时不作为分隔符，因此支持 `key in (a,b)` 这类表达式。
 *
 * @param selector selector 字符串。
 * @return 条件列表。
 */
std::vector<std::string> split_selector_terms(const std::string &selector) {
    std::vector<std::string> terms;
    std::string current;
    int depth = 0;
    for (char ch : selector) {
        if (ch == '(') ++depth;
        if (ch == ')' && depth > 0) --depth;
        if (ch == ',' && depth == 0) {
            std::string term = trim(current);
            if (!term.empty()) terms.push_back(term);
            current.clear();
            continue;
        }
        current.push_back(ch);
    }
    std::string term = trim(current);
    if (!term.empty()) terms.push_back(term);
    return terms;
}

/**
 * @brief 解析 selector 中的取值列表。
 * @param list_text 形如 `(a,b)` 或 `a,b` 的字符串。
 * @return 去除括号和空白后的取值列表。
 */
std::vector<std::string> parse_value_list(std::string list_text) {
    list_text = trim(list_text);
    if (!list_text.empty() && list_text.front() == '(') list_text.erase(list_text.begin());
    if (!list_text.empty() && list_text.back() == ')') list_text.pop_back();
    return split_csv(list_text);
}

/**
 * @brief 判断字符串是否在列表中。
 */
bool value_in_list(const std::string &value, const std::vector<std::string> &items) {
    return std::find(items.begin(), items.end(), value) != items.end();
}

/**
 * @brief 判断单个 selector 条件是否匹配。
 */
bool term_matches(const StringMap &items, std::string term) {
    term = trim(term);
    if (term.empty()) return true;

    std::size_t pos = term.find(" notin ");
    if (pos != std::string::npos) {
        std::string key = trim(term.substr(0, pos));
        std::string list = term.substr(pos + 7);
        auto it = items.find(key);
        return !value_in_list(it == items.end() ? std::string() : it->second, parse_value_list(list));
    }

    pos = term.find(" in ");
    if (pos != std::string::npos) {
        std::string key = trim(term.substr(0, pos));
        std::string list = term.substr(pos + 4);
        auto it = items.find(key);
        return it != items.end() && value_in_list(it->second, parse_value_list(list));
    }

    pos = term.find("!=");
    if (pos != std::string::npos) {
        std::string key = trim(term.substr(0, pos));
        std::string value = trim(term.substr(pos + 2));
        auto it = items.find(key);
        return it == items.end() || it->second != value;
    }

    pos = term.find("==");
    std::size_t op_len = 2;
    if (pos == std::string::npos) {
        pos = term.find('=');
        op_len = 1;
    }
    if (pos != std::string::npos) {
        std::string key = trim(term.substr(0, pos));
        std::string value = trim(term.substr(pos + op_len));
        auto it = items.find(key);
        return it != items.end() && it->second == value;
    }

    if (!term.empty() && term.front() == '!') {
        return items.find(trim(term.substr(1))) == items.end();
    }
    return items.find(term) != items.end();
}

} // namespace

std::vector<std::string> split_csv(const std::string &text) {
    std::vector<std::string> values;
    std::stringstream ss(text);
    std::string item;
    while (std::getline(ss, item, ',')) {
        item = trim(item);
        if (!item.empty()) values.push_back(item);
    }
    return values;
}

bool selector_matches(const StringMap &items, const std::string &selector) {
    if (trim(selector).empty()) return true;
    for (const std::string &term : split_selector_terms(selector)) {
        if (!term_matches(items, term)) return false;
    }
    return true;
}

std::string effective_status(const std::string &status, bool remediated, const std::string &healthy_value) {
    if (remediated && status != healthy_value) return "recovering";
    return status;
}

void DemoState::reset(const DemoRuntimeOptions &options) {
    std::lock_guard<std::mutex> lock(mutex_);
    options_ = options;
    remediated_ = false;
    audit_count_ = 0;

    objects_ = {
        {"subnet-east-line3", "subnet-node", "东区产线 3 子网", "warning", "ifrpc-root-center",
         map_of({{"site", "shanghai-east"}, {"line", "line-3"}, {"zone", "east"}}),
         map_of({{"source.runtime", "ifrpc-cpp"}, {"cascade.role", "root"}})},
        {"node-service-device-ingest-east", "node-service", "device-ingest-east", "critical", "ifrpc-edge-east-a",
         map_of({{"site", "shanghai-east"}, {"line", "line-3"}, {"app", "device-ingest"}}),
         map_of({{"version", "1.7.2"}, {"p95_ms", "1480"}, {"source.runtime", "ifrpc-cpp"}})},
        {"service-group-device-ingest-east", "service-group", "device-ingest-east", "critical", "ifrpc-root-center",
         map_of({{"site", "shanghai-east"}, {"line", "line-3"}, {"service_group", "device-ingest-east"}}),
         map_of({{"health_score", "62"}, {"owner", "ops-shanghai"}})},
        {"pod-hub-east-03", "pod-hub", "pod-hub-east-03", "warning", "ifrpc-edge-east-b-c",
         map_of({{"site", "shanghai-east"}, {"line", "line-3"}, {"hub", "east-03"}}),
         map_of({{"source.runtime", "ifrpc-c"}, {"edge.role", "standby"}})},
        {"pod-ingest-east-a", "pod", "pod-ingest-east-a", "critical", "ifrpc-edge-east-a",
         map_of({{"site", "shanghai-east"}, {"line", "line-3"}, {"app", "device-ingest"}, {"role", "primary"}}),
         map_of({{"source.runtime", "ifrpc-cpp"}, {"traffic", "65"}})},
        {"pod-ingest-east-b", "pod", "pod-ingest-east-b", "healthy", "ifrpc-edge-east-b-c",
         map_of({{"site", "shanghai-east"}, {"line", "line-3"}, {"app", "device-ingest"}, {"role", "standby"}}),
         map_of({{"source.runtime", "ifrpc-c"}, {"traffic", "35"}})}
    };

    devices_ = {
        {"gateway-east-01", "gateway", "东区一号边缘网关", "degraded", "ifrpc-edge-east-a",
         map_of({{"site", "shanghai-east"}, {"line", "line-3"}, {"criticality", "high"}}),
         map_of({{"config_hash", "cfg-drift-91a"}, {"expected_config_hash", "cfg-7f2c"}, {"source.runtime", "ifrpc-cpp"}})},
        {"plc-line-3", "plc", "产线 3 主 PLC", "degraded", "ifrpc-edge-east-a",
         map_of({{"site", "shanghai-east"}, {"line", "line-3"}}),
         map_of({{"upstream_gateway", "gateway-east-01"}, {"source.runtime", "ifrpc-cpp"}})},
        {"sensor-line3-17", "sensor", "温振传感器 17", "offline", "ifrpc-edge-east-b-c",
         map_of({{"site", "shanghai-east"}, {"line", "line-3"}, {"device_class", "sensor"}}),
         map_of({{"source.runtime", "ifrpc-c"}, {"firmware", "1.3.9"}})},
        {"camera-line3-qc", "camera", "质检相机", "online", "ifrpc-edge-east-b-c",
         map_of({{"site", "shanghai-east"}, {"line", "line-3"}, {"device_class", "vision"}}),
         map_of({{"source.runtime", "ifrpc-c"}, {"firmware", "2.1.0"}})}
    };

    // Edge 进程只保留本节点数据；root-center 保留全量级联快照。
    if (options_.role != "root") {
        objects_.erase(std::remove_if(objects_.begin(), objects_.end(), [&](const MonitorObject &o) {
            return o.source != options_.node;
        }), objects_.end());
        devices_.erase(std::remove_if(devices_.begin(), devices_.end(), [&](const DeviceRecord &d) {
            return d.source != options_.node;
        }), devices_.end());
    }
}

DemoRuntimeOptions DemoState::options() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return options_;
}

std::vector<MonitorObject> DemoState::monitor_objects() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return objects_;
}

std::vector<DeviceRecord> DemoState::devices() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return devices_;
}

bool DemoState::remediated() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return remediated_;
}

int DemoState::audit_count() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return audit_count_;
}

void DemoState::record_audit() {
    std::lock_guard<std::mutex> lock(mutex_);
    ++audit_count_;
}

void DemoState::mark_remediated() {
    std::lock_guard<std::mutex> lock(mutex_);
    remediated_ = true;
}

void apply_command_line_to_environment(int argc, char **argv) {
    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--role" && i + 1 < argc) {
#ifdef _WIN32
            _putenv_s("DEMO_ROLE", argv[++i]);
#else
            setenv("DEMO_ROLE", argv[++i], 1);
#endif
        } else if (arg == "--port" && i + 1 < argc) {
#ifdef _WIN32
            _putenv_s("PORT", argv[++i]);
#else
            setenv("PORT", argv[++i], 1);
#endif
        } else if (arg == "--node" && i + 1 < argc) {
#ifdef _WIN32
            _putenv_s("DEMO_NODE", argv[++i]);
#else
            setenv("DEMO_NODE", argv[++i], 1);
#endif
        }
    }
}

DemoRuntimeOptions runtime_options_from_environment() {
    DemoRuntimeOptions options;
    options.role = env_or("DEMO_ROLE", "root");
    options.node = env_or("DEMO_NODE", options.role == "root" ? "ifrpc-root-center" : "ifrpc-edge-east-a");
    options.runtime = "ifrpc-cpp";
    options.port = std::atoi(env_or("PORT", options.role == "root" ? "18080" : "18081"));

    const char *children = std::getenv("CHILD_ENDPOINTS");
    if (children) {
        options.children = split_csv(children);
    } else if (options.role == "root") {
        options.children = split_csv("http://ifrpc-edge-east-a:18081,http://ifrpc-edge-east-b-c:18082");
    }
    return options;
}

} // namespace ifrpc_demo
