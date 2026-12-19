import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

interface Group {
  agents: string[];
  disallow: string[];
  delay: number | null;
}

/** Groups as a crawler reads them: consecutive User-agent lines share the rules that follow. */
function groups(text: string): Group[] {
  const out: Group[] = [];
  let open = false;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*/, "").trim();
    const at = line.indexOf(":");
    if (at < 0) continue;
    const field = line.slice(0, at).trim().toLowerCase();
    const value = line.slice(at + 1).trim();
    if (field === "user-agent") {
      if (!open) out.push({ agents: [], disallow: [], delay: null });
      out[out.length - 1]?.agents.push(value);
      open = true;
      continue;
    }
    open = false;
    const group = out[out.length - 1];
    if (!group) continue;
    if (field === "disallow") group.disallow.push(value);
    if (field === "crawl-delay") group.delay = Number(value);
  }
  return out;
}

const all = groups(readFileSync(join(import.meta.dirname, "..", "public", "robots.txt"), "utf8"));
const forAgent = (name: string) => all.find((group) => group.agents.includes(name));

describe("robots.txt", () => {
  it("names each crawler in one group only", () => {
    const names = all.flatMap((group) => group.agents);
    expect(new Set(names).size).toBe(names.length);
  });

  it("keeps every crawler it lets in out of the same private paths", () => {
    const everyone = forAgent("*");
    expect(everyone?.disallow).toContain("/api/");
    const letIn = all.filter((group) => !group.disallow.includes("/"));
    expect(letIn.length).toBeGreaterThan(1);
    for (const group of letIn) expect(group.disallow).toEqual(everyone?.disallow);
  });

  it("slows the AI crawlers and turns the marketing crawlers away", () => {
    expect(forAgent("*")?.delay).toBe(2);
    for (const name of ["GPTBot", "ClaudeBot", "meta-webindexer"]) {
      expect(forAgent(name)?.delay).toBe(10);
    }
    for (const name of ["SemrushBot", "AhrefsBot"]) {
      expect(forAgent(name)?.disallow).toEqual(["/"]);
    }
  });
});
