import { describe, expect, it } from "vitest";
import { mergeConfig } from "../src/config/loadConfig";

describe("config precedence", () => {
  it("uses later config parts as higher priority", () => {
    const config = mergeConfig({ protocol: "mcp", runtime: "lite" }, { protocol: "openai-tools" }, { runtime: "langgraph", autoConfirm: true });
    expect(config.protocol).toBe("openai-tools");
    expect(config.runtime).toBe("langgraph");
    expect(config.autoConfirm).toBe(true);
  });

  it("merges Ollama model settings without erasing defaults", () => {
    const config = mergeConfig({ model: { enabled: true, provider: "ollama", model: "qwen3:4b" } as any });
    expect(config.model.enabled).toBe(true);
    expect(config.model.provider).toBe("ollama");
    expect(config.model.model).toBe("qwen3:4b");
    expect(config.model.baseUrl).toBe("http://127.0.0.1:11434");
  });
});
