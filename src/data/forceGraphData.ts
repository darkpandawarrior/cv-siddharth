// Adapters from the generated graph data to the shape ForceGraph draws. Pure:
// no three, no React, so the SSR'd flat list and the tests read the same set.
import { kmpGraph } from "./kmpGraph.ts";
import { systemGraph } from "./systemGraph.ts";
import { surfaces, WALL_GROUPS } from "./surfaces.ts";
import type { ForceEdge, ForceNode } from "../lib/forceLayout3d.ts";

export interface ForceGraphData {
  nodes: ForceNode[];
  edges: ForceEdge[];
  /** group -> theme token name; read through readToken() at render. */
  groups: Record<string, { token: string; fallback: string; label: string }>;
}

/** kmp-toolkit modules (small) x consumer apps (large), joined by real `usedBy` records, plus the two hubs. */
export function kmpForceGraph(g = kmpGraph): ForceGraphData {
  const nodes: ForceNode[] = [
    { id: "kmp-toolkit", group: "hub", label: "kmp-toolkit", weight: 3 },
    { id: "kmp-build-logic", group: "hub", label: "kmp-build-logic", weight: 3 },
    ...g.consumers.map((c) => ({ id: c.id, group: "app", label: c.label, weight: 2 })),
    ...g.modules.map((m) => ({ id: `mod:${m.id}`, group: "module", label: m.id, weight: 1 })),
  ];
  const edges: ForceEdge[] = [
    ...g.dependencySpine.map((e) => ({ from: e.from, to: e.to })),
    ...g.modules.flatMap((m) => [
      { from: "kmp-toolkit", to: `mod:${m.id}` },
      ...m.usedBy.map((u) => ({ from: `mod:${m.id}`, to: u.app })),
    ]),
  ];
  return {
    nodes,
    edges,
    groups: {
      hub: { token: "--color-signal", fallback: "#3ddc84", label: "shared library" },
      app: { token: "--color-accent", fallback: "#f2a13d", label: "app" },
      module: { token: "--color-probe", fallback: "#5ee6ff", label: "module" },
    },
  };
}

const SYSTEM_GROUP: ForceGraphData["groups"] = {
  repo: { token: "--color-signal", fallback: "#3ddc84", label: "repo" },
  employer: { token: "--color-accent", fallback: "#f2a13d", label: "employer" },
  series: { token: "--color-alt", fallback: "#db61ff", label: "writing series" },
  surface: { token: "--color-probe", fallback: "#5ee6ff", label: "room or corpus" },
  channel: { token: "--color-warn", fallback: "#f0883e", label: "channel" },
};

/** The whole-site system graph: repos, employers, series, surfaces and channels, and how they connect. */
export function systemForceGraph(g = systemGraph): ForceGraphData {
  return {
    nodes: g.nodes.map((n) => ({ id: n.id, group: n.kind, label: n.label, weight: n.kind === "repo" ? 2 : 1 })),
    edges: g.edges.map((e) => ({ from: e.from, to: e.to })),
    groups: SYSTEM_GROUP,
  };
}

const ROOM_TOKEN: Record<string, { token: string; fallback: string }> = {
  proof: { token: "--color-signal", fallback: "#3ddc84" },
  runs: { token: "--color-probe", fallback: "#5ee6ff" },
  corpus: { token: "--color-warn", fallback: "#f0883e" },
  writing: { token: "--color-alt", fallback: "#db61ff" },
};

/**
 * The world as navigation: this site at the centre, one hub per chapter, every
 * surface (room or page) around its chapter. Built from the same registry the
 * wall, the launcher and the footer read, so a new route appears here with no
 * edit. Each surface node carries its route as `href`.
 */
export function roomsForceGraph(): ForceGraphData {
  const nodes: ForceNode[] = [
    { id: "site", group: "site", label: "This site", weight: 3 },
    ...WALL_GROUPS.map((g) => ({ id: `chapter:${g.group}`, group: g.group, label: g.label, weight: 2 })),
    ...surfaces.map((s) => ({ id: s.to, group: s.group, label: s.label, weight: 1, href: s.to })),
  ];
  const edges: ForceEdge[] = [
    ...WALL_GROUPS.map((g) => ({ from: "site", to: `chapter:${g.group}` })),
    ...surfaces.map((s) => ({ from: `chapter:${s.group}`, to: s.to })),
  ];
  const groups: ForceGraphData["groups"] = {
    site: { token: "--color-accent", fallback: "#f2a13d", label: "this site" },
  };
  for (const g of WALL_GROUPS) groups[g.group] = { ...ROOM_TOKEN[g.group], label: g.label.toLowerCase() };
  return { nodes, edges, groups };
}
