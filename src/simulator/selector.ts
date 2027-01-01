export type SelectorOp = "exists" | "not-exists" | "eq" | "neq" | "in" | "notin";
export interface SelectorRequirement {
  key: string;
  op: SelectorOp;
  values: string[];
}

export function parseSelector(selector?: string): SelectorRequirement[] {
  if (!selector || !selector.trim()) return [];
  return splitSelector(selector).map(parseRequirement);
}

export function matchSelector(kv: Record<string, string>, selector?: string): boolean {
  return parseSelector(selector).every((req) => matchRequirement(kv, req));
}

function splitSelector(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of selector) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
    if (depth < 0) throw new Error(`invalid selector: unmatched ')' in ${selector}`);
  }
  if (depth !== 0) throw new Error(`invalid selector: unmatched '(' in ${selector}`);
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseRequirement(text: string): SelectorRequirement {
  if (text.startsWith("!")) return { key: cleanKey(text.slice(1)), op: "not-exists", values: [] };
  const inMatch = text.match(/^([A-Za-z0-9_.\/-]+)\s+(in|notin)\s*\((.*)\)$/);
  if (inMatch) {
    return { key: cleanKey(inMatch[1]), op: inMatch[2] as "in" | "notin", values: inMatch[3].split(",").map((x) => x.trim()).filter(Boolean) };
  }
  const neqIndex = text.indexOf("!=");
  if (neqIndex >= 0) return { key: cleanKey(text.slice(0, neqIndex)), op: "neq", values: [text.slice(neqIndex + 2).trim()] };
  const eq2Index = text.indexOf("==");
  if (eq2Index >= 0) return { key: cleanKey(text.slice(0, eq2Index)), op: "eq", values: [text.slice(eq2Index + 2).trim()] };
  const eqIndex = text.indexOf("=");
  if (eqIndex >= 0) return { key: cleanKey(text.slice(0, eqIndex)), op: "eq", values: [text.slice(eqIndex + 1).trim()] };
  return { key: cleanKey(text), op: "exists", values: [] };
}

function cleanKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed || !/^[A-Za-z0-9_.\/-]+$/.test(trimmed)) throw new Error(`invalid selector key: ${key}`);
  return trimmed;
}

function matchRequirement(kv: Record<string, string>, req: SelectorRequirement): boolean {
  const has = Object.prototype.hasOwnProperty.call(kv, req.key);
  const value = kv[req.key];
  switch (req.op) {
    case "exists": return has;
    case "not-exists": return !has;
    case "eq": return has && value === req.values[0];
    case "neq": return !has || value !== req.values[0];
    case "in": return has && req.values.includes(value);
    case "notin": return !has || !req.values.includes(value);
  }
}
