import { describe, expect, it } from "vitest";
import { systemGraph, includeBuildPairs } from "./systemGraph.ts";
import { kmpForceGraph, systemForceGraph, roomsForceGraph } from "./forceGraphData.ts";
import { forceLayout3d, neighbourhood, type ForceNode, type ForceEdge } from "../lib/forceLayout3d.ts";
import { RELATED_SERIES } from "./connections.ts";
import { projects, caseStudies } from "./profile.ts";
import { writing } from "./writing.ts";
import { STAMP_RE } from "./freshnessSla.ts";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ids = new Set(systemGraph.nodes.map((n) => n.id));
const byId = new Map(systemGraph.nodes.map((n) => [n.id, n]));

describe("systemGraph: the registry every repo/employer/series/surface/channel connects through", () => {
  it.each(projects.map((p) => p.slug))("every project slug (%s) is a node", (slug) => {
    expect(ids.has(slug), `profile.ts's project "${slug}" has no systemGraph node`).toBe(true);
  });

  it("every RELATED_SERIES key resolves to a project, a case study, or the employer", () => {
    const projectSlugs = new Set(projects.map((p) => p.slug));
    const caseStudySlugs = new Set(caseStudies.map((c) => c.slug));
    for (const key of Object.keys(RELATED_SERIES)) {
      const resolves = projectSlugs.has(key) || caseStudySlugs.has(key);
      expect(resolves, `RELATED_SERIES["${key}"] names neither a project nor a case study`).toBe(true);
      const from = projectSlugs.has(key) ? key : "dice";
      expect(ids.has(from), `RELATED_SERIES["${key}"] resolves to "${from}", which has no systemGraph node`).toBe(true);
    }
  });

  it("names every series RELATED_SERIES points at as a systemGraph node", () => {
    const seriesInGraph = new Set(writing.series.map((s) => s.id));
    for (const seriesIds of Object.values(RELATED_SERIES)) {
      for (const sid of seriesIds) expect(ids.has(sid) && seriesInGraph.has(sid)).toBe(true);
    }
  });

  it("has no dead ends — every node touches at least one edge", () => {
    const touched = new Set<string>();
    for (const e of systemGraph.edges) { touched.add(e.from); touched.add(e.to); }
    const deadEnds = [...ids].filter((id) => !touched.has(id));
    expect(deadEnds, `these systemGraph nodes carry zero edges: ${deadEnds.join(", ")}`).toEqual([]);
  });

  it("every includeBuild edge names a repo node on both ends", () => {
    const includeBuildEdges = systemGraph.edges.filter((e) => e.kind === "includeBuild");
    for (const e of includeBuildEdges) {
      expect(byId.get(e.from)?.kind, `includeBuild edge ${e.from}->${e.to}: "${e.from}" is not a repo node`).toBe("repo");
      expect(byId.get(e.to)?.kind, `includeBuild edge ${e.from}->${e.to}: "${e.to}" is not a repo node`).toBe("repo");
    }
  });

  it("every edge names two nodes that actually exist", () => {
    for (const e of systemGraph.edges) {
      expect(ids.has(e.from), `edge ${e.kind} names "${e.from}", which has no node`).toBe(true);
      expect(ids.has(e.to), `edge ${e.kind} names "${e.to}", which has no node`).toBe(true);
    }
  });

  it("only ever tags an edge measured or declared", () => {
    for (const e of systemGraph.edges) expect(["measured", "declared"]).toContain(e.evidence);
  });

  it("carries a generatedAt stamp freshnessSla.ts / ops.ts can see", () => {
    const raw = readFileSync(fileURLToPath(new URL("./systemGraph.ts", import.meta.url)), "utf8");
    expect(STAMP_RE.test(raw)).toBe(true);
  });

  // trove-map#0: the harness path leak was 15 edges carrying AgentHarness/...
  // or reference_all_repos.md in `detail`. No page renders them as text, but
  // they ship in the client bundle, so `detail` is scrubbed to a description.
  it("no edge detail leaks an internal harness path", () => {
    const leaky = systemGraph.edges.filter((e) => e.detail && /AgentHarness\/|reference_[a-z_]+\.md|\.md$/.test(e.detail));
    expect(leaky, `these edges leak a harness path in detail: ${leaky.map((e) => `${e.from}->${e.to}`).join(", ")}`).toEqual([]);
  });

  it("includeBuildPairs measures the portfolio twin's includeBuild of kmp-toolkit and kmp-build-logic (E1)", () => {
    expect(includeBuildPairs).toContainEqual(["portfolio", "kmp-toolkit"]);
    expect(includeBuildPairs).toContainEqual(["portfolio", "kmp-build-logic"]);
  });

  it("every operates target is a node", () => {
    const operatesEdges = systemGraph.edges.filter((e) => e.kind === "operates");
    expect(operatesEdges.length).toBeGreaterThan(0);
    for (const e of operatesEdges) expect(ids.has(e.to), `operates edge targets "${e.to}", which has no node`).toBe(true);
  });
});

// --- 3D force graph: layout and adapters ---

const nodes: ForceNode[] = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, group: "g", label: id }));
const edges: ForceEdge[] = [
  { from: "a", to: "b" }, { from: "b", to: "c" }, { from: "a", to: "c" }, // a triangle
  { from: "d", to: "e" }, // a separate pair; f is isolated
];
const dist = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

describe("forceLayout3d (src/lib/forceLayout3d.ts)", () => {
  it("is deterministic: same input, same picture", () => {
    expect(forceLayout3d(nodes, edges)).toEqual(forceLayout3d(nodes, edges));
  });
  it("returns finite positions inside the radius", () => {
    const l = forceLayout3d(nodes, edges, { radius: 2 });
    for (const id of Object.keys(l)) {
      expect(l[id].every(Number.isFinite)).toBe(true);
      expect(Math.hypot(...l[id])).toBeLessThanOrEqual(2 + 1e-9);
    }
  });
  it("pulls linked nodes closer than unlinked ones", () => {
    const l = forceLayout3d(nodes, edges);
    expect(dist(l.a, l.b)).toBeLessThan(dist(l.a, l.f));
    expect(dist(l.d, l.e)).toBeLessThan(dist(l.a, l.d));
  });
  it("ignores edges to unknown ids and handles an empty graph", () => {
    expect(() => forceLayout3d(nodes, [{ from: "a", to: "zzz" }])).not.toThrow();
    expect(forceLayout3d([], [])).toEqual({});
  });
  it("neighbourhood includes the node and its neighbours only", () => {
    expect([...neighbourhood("a", edges)].sort()).toEqual(["a", "b", "c"]);
    expect([...neighbourhood("f", edges)]).toEqual(["f"]);
  });
});

describe("force graph adapters", () => {
  for (const [name, g] of [["kmp", kmpForceGraph()], ["system", systemForceGraph()], ["rooms", roomsForceGraph()]] as const) {
    it(`${name}: ids are unique and every edge lands on a node`, () => {
      const ids = new Set(g.nodes.map((n) => n.id));
      expect(ids.size).toBe(g.nodes.length);
      for (const e of g.edges) {
        expect(ids.has(e.from), `${e.from}`).toBe(true);
        expect(ids.has(e.to), `${e.to}`).toBe(true);
      }
    });
    it(`${name}: every node group has a colour`, () => {
      for (const n of g.nodes) expect(g.groups[n.group], n.group).toBeDefined();
    });
  }
});

describe("rooms graph (the world as navigation)", () => {
  it("has a node with an href for every registered surface", async () => {
    const { surfaces } = await import("./surfaces.ts");
    const g = roomsForceGraph();
    const hrefs = new Set(g.nodes.map((n) => n.href).filter(Boolean));
    for (const s of surfaces) expect(hrefs.has(s.to), s.to).toBe(true);
  });
});
