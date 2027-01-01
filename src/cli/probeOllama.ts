import { Command } from "commander";
import { loadDemoConfig } from "../config/loadConfig";
import { probeOllama } from "../agent-common/ollama";

const program = new Command();
program
  .option("--base-url <url>", "Ollama base URL")
  .option("--model <model>", "preferred Ollama model")
  .option("--timeout-ms <ms>", "probe timeout")
  .parse(process.argv);

const opts = program.opts();
const config = loadDemoConfig({
  cwd: process.cwd(),
  cli: {
    model: {
      enabled: true,
      provider: "ollama",
      baseUrl: opts.baseUrl,
      model: opts.model,
      timeoutMs: opts.timeoutMs ? Number(opts.timeoutMs) : undefined
    }
  }
});

const result = await probeOllama(config.model.baseUrl, config.model.model, config.model.timeoutMs);
console.log(JSON.stringify(result, null, 2));
process.exitCode = result.ok ? 0 : 1;
