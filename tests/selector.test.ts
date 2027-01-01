import { describe, expect, it } from "vitest";
import { matchSelector, parseSelector } from "../src/simulator/selector";

describe("selector parser", () => {
  it("matches Kubernetes subset selector forms", () => {
    const labels = { site: "shanghai-east", line: "line-3", role: "primary", criticality: "high" };
    expect(matchSelector(labels, "site=shanghai-east,line==line-3,criticality in (high,medium),role!=standby")).toBe(true);
    expect(matchSelector(labels, "!site")).toBe(false);
    expect(matchSelector(labels, "role notin (standby,backup)")).toBe(true);
    expect(parseSelector("site,role!=standby")).toHaveLength(2);
  });

  it("rejects invalid selector", () => {
    expect(() => parseSelector("bad key=value")).toThrow();
  });
});
