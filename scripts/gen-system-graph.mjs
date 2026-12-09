// scripts/gen-system-graph.mjs
/**
 * Emits src/data/systemGraph.ts — one registry of every repo, employer,
 * writing series, distribution channel and "room/corpus" surface, and how
 * they actually connect. Two kinds of edge, and the file never blurs them:
 *
 *   measured — read from a source that can be re-checked: a sibling repo's
 *              settings.gradle.kts (`includeBuild`), a project's own
 *              `deployments`/`targets[].liveUrl` in profile.ts, or the simple
 *              fact that a surface is a route on this domain.
 *   declared — hand-documented elsewhere and merely projected here:
 *              connections.ts's RELATED_SERIES, and the dice → doori →
 *              kmp-toolkit extraction lineage in
 *              AgentHarness/plans/portfolio-extraction/CAPABILITY-GAP-ROADMAP.md.
 *
 * Also derives src/data/storyMap.ts's NODES/EDGES from this graph: the
 * constellation keeps its own curated topology (a force-directed render of
 * the FULL graph — 30+ nodes, most of them infra repos and distribution
 * channels nobody clicks through to — would be unreadable next to the
 * "everything connects" pitch it exists to make), but the x/y layout is
 * computed by BFS layering from "sid" rather than hand-placed, and the
 * project → portfolio `runs-here` edges are pulled from the graph rather than
 * re-declared.
 * // the constellation's node/label/color manifest and its
 * // "declared" hub-spoke wiring stay a small hand-curated table (same
 * // shape as RELATED_SERIES — a legibility choice, not a measurement).
 * // Upgrade path if the full graph ever needs its own view: a second,
 * // denser page reusing the same systemGraph.ts rather than growing this one.
 *
 * Sibling-checkout scan (`includeBuild`) follows gen-ops.mjs's contract:
 * absent siblings (CI, a fresh clone, this repo checked out somewhere the
 * relative `../../Android` / `../../KMP` guess doesn't resolve) keep whatever
 * was last committed and the run still exits 0, same as gen-timeline.mjs.
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(root, "src", "data");
const graphOut = join(dataDir, "systemGraph.ts");
const storyOut = join(dataDir, "storyMap.ts");

const { projects } = await import(join(dataDir, "profile.ts"));
const { RELATED_SERIES } = await import(join(dataDir, "connections.ts"));
const { writing } = await import(join(dataDir, "writing.ts"));
const { HEAVY_ASSET_BASE } = await import(join(root, "src", "lib", "assetBase.ts"));
const { surfaces } = await import(join(dataDir, "surfaces.ts"));
const { BOOKS_BEFORE_BROS, SERIES_PROJECT } = await import(join(dataDir, "writingMeta.ts"));
const { upstreamMergedPRs } = await import(join(dataDir, "profile", "openSource.ts"));
const { mifosMergedPRs } = await import(join(dataDir, "careerOpsUpstream.ts"));

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/* ── Nodes ─────────────────────────────────────────────────────────────── */

// Repos this site's own generated data (profile.ts) never mentions, but which
// the rest of the system (the ops leverage board, AgentHarness's own memory)
// already treats as real repos: the two convention/library repos every KMP
// app vendors, the template a new one starts from, and the two repos that
// build and run this whole multi-repo setup rather than shipping a product.
const INFRA_REPOS = ["kmp-build-logic", "kmp-toolkit", "kmp-app-template", "career-ops", "agent-harness", "darkpandawarrior"];
// Most infra repo nodes are labelled by their own id; a couple read better as
// what they actually are on this site (E3: the profile README pipeline).
const INFRA_LABELS = { darkpandawarrior: "GitHub profile README" };

const repoNodes = [
  ...projects.map((p) => ({ id: p.slug, kind: "repo", label: p.name ?? p.slug })),
  // An infra repo that is also a registry project (agent-harness since 2026-12-09) is one node, labelled by the project.
  ...INFRA_REPOS.filter((id) => !projects.some((p) => p.slug === id)).map((id) => ({ id, kind: "repo", label: INFRA_LABELS[id] ?? id })),
];
const repoIds = new Set(repoNodes.map((n) => n.id));

const employerNodes = [{ id: "dice", kind: "employer", label: "Dice.tech" }];

const seriesNodes = writing.series.map((s) => ({ id: s.id, kind: "series", label: s.title }));

// "room or corpus": a full-screen instrument (kind === "room") or a long
// record read as evidence (group === "corpus") — the two surface flavours a
// visitor experiences as a destination in its own right, as opposed to an
// ordinary scroll section of the homepage.
const surfaceNodes = surfaces
  .filter((s) => s.kind === "room" || s.group === "corpus")
  .map((s) => ({ id: s.to, kind: "surface", label: s.label }));

const channels = [...new Set(projects.flatMap((p) => (p.deployments ?? []).map((d) => d.channel)))].sort();
const channelNodes = channels.map((c) => ({ id: `channel:${slugify(c)}`, kind: "channel", label: c }));

const nodes = [...repoNodes, ...employerNodes, ...seriesNodes, ...surfaceNodes, ...channelNodes];

/* ── Edges ─────────────────────────────────────────────────────────────── */

const edges = [];
const add = (from, to, kind, evidence, detail, url) => edges.push({ from, to, kind, evidence, detail, url });

// born-from (declared): connections.RELATED_SERIES, project → series. A key
// that names a Dice case study rather than one of this site's own projects
// (crash-reduction, gps-accuracy, compose-migration — connections.test.ts
// already pins RELATED_SERIES to only ever be keyed by a project or a case
// study) rolls up to the employer: that work happened at Dice, not in a repo
// this site can point at.
const projectSlugs = new Set(projects.map((p) => p.slug));
for (const [key, seriesIds] of Object.entries(RELATED_SERIES)) {
  const from = projectSlugs.has(key) ? key : "dice";
  for (const sid of seriesIds) add(from, sid, "born-from", "declared", SERIES_PROJECT[sid]?.label, `/loopdown#series-${sid}`);
}

// ships (measured): profile.ts deployments, project → distribution channel.
for (const p of projects) {
  for (const d of p.deployments ?? []) {
    add(p.slug, `channel:${slugify(d.channel)}`, "ships", "measured", d.detail, d.url);
  }
}

// runs-here (measured): any targets[].liveUrl this repo ships itself, project
// → portfolio. Guarded against portfolio's own liveUrl, which would otherwise
// draw an edge to itself. Used to be a relative-path check ("hosted on this
// domain"), but these builds moved off Vercel onto GitHub Pages (see
// src/lib/assetBase.ts) — liveUrl is now HEAVY_ASSET_BASE-prefixed, so a
// relative-only check silently stopped matching any of them and this
// generator quietly dropped every one of these edges on its next run. `detail`
// still records the relative path, not the absolute URL, to match its
// pre-existing shape and stay short.
for (const p of projects) {
  if (p.slug === "portfolio") continue;
  for (const t of p.targets ?? []) {
    const rel = t.liveUrl?.startsWith("/")
      ? t.liveUrl
      : t.liveUrl?.startsWith(HEAVY_ASSET_BASE)
        ? t.liveUrl.slice(HEAVY_ASSET_BASE.length)
        : null;
    if (rel) add(p.slug, "portfolio", "runs-here", "measured", rel);
  }
}
// Every room/corpus surface is, definitionally, a route on this same domain —
// the measured half of "runs-here" extended to the surfaces, which is also
// what keeps a surface node from being a dead end.
for (const s of surfaceNodes) add(s.id, "portfolio", "runs-here", "measured", "site route");

// extracted-from (declared): the roadmap this site does not re-derive, only
// cites. Scrubbed to a description rather than the private harness's own
// internal path — the graph ships in the client bundle, so its `detail`
// strings are public even though nothing renders them as text (trove-map#0).
const ROADMAP = "extraction lineage (documented in the private harness)";
add("dice", "doori", "extracted-from", "declared", ROADMAP);
add("doori", "kmp-toolkit", "extracted-from", "declared", ROADMAP);

// operates (declared): agent-harness runs every repo here, including itself
// excluded. Scrubbed the same way as ROADMAP above — no internal memory path.
for (const id of repoIds) if (id !== "agent-harness") add("agent-harness", id, "operates", "declared", "operated by the private agent harness");

// rebuilds (declared, E2): Candidai's own README calls itself "a native
// rebuild of the career-ops job-search engine" — an editorial claim, not
// something this generator re-verifies against either codebase.
add("candidai", "career-ops", "rebuilds", "declared", "Candidai README: a native rebuild of career-ops", "https://github.com/career-ops-hq/career-ops");

// feeds-data (measured, E3): scan the profile README repo's own generator
// scripts for a literal reference to this site's src/data/*.ts — the real
// direction of the join is site -> profile, not the other way round
// (trove-map#0). Same last-committed-on-missing-sibling contract as
// includeBuildPairs below: a fresh clone or CI without the sibling checked
// out keeps whatever was last measured rather than shipping a false empty.
const PROFILE_SCRIPTS = join(root, "..", "..", "Profile", "darkpandawarrior", "scripts");
function scanProfileFeeds(dir) {
  if (!existsSync(dir)) return null;
  const files = new Set();
  for (const entry of readdirSync(dir)) {
    if (!entry.endsWith(".mjs")) continue;
    const text = readFileSync(join(dir, entry), "utf8");
    for (const m of text.matchAll(/cv-siddharth\/main\/src\/data\/(\w+)\.ts/g)) files.add(`${m[1]}.ts`);
  }
  return [...files].sort();
}

let feedsDataFiles = scanProfileFeeds(PROFILE_SCRIPTS);
if (!feedsDataFiles && existsSync(graphOut)) {
  const prev = readFileSync(graphOut, "utf8");
  const m = /export const feedsDataFiles = (\[[\s\S]*?\]) as const;/.exec(prev);
  if (m) feedsDataFiles = JSON.parse(m[1]);
}
if (!feedsDataFiles) feedsDataFiles = [];
if (feedsDataFiles.length) {
  add("portfolio", "darkpandawarrior", "feeds-data", "measured", feedsDataFiles.join(", "), "https://github.com/darkpandawarrior/darkpandawarrior");
}

// includeBuild (measured): parsed from each sibling repo's settings.gradle.kts,
// same local-sibling pattern gen-ops.mjs uses for the leverage board. Absent
// siblings keep the last committed includeBuild edges and exit 0.
const ANDROID = join(root, "..", "..", "Android");
const KMP = join(root, "..", "..", "KMP");
const CANDIDATE_DIRS = {
  doori: [join(ANDROID, "Doori"), join(ANDROID, "Mileway")],
  gaddi: [join(ANDROID, "Gaddi"), join(ANDROID, "Kursi")],
  "paymentslab-kmp": [join(ANDROID, "PaymentsLab-KMP"), join(ANDROID, "PaymentsLab")],
  candidai: [join(ANDROID, "Candidai"), join(ANDROID, "HireSignal")],
  "kmp-toolkit": [join(KMP, "kmp-toolkit")],
  "kmp-app-template": [join(KMP, "kmp-app-template")],
  // E1: the Compose twin's includeBuild of kmp-toolkit/kmp-build-logic — the
  // one basename match the existing scan already resolves (REPO_BASENAMES).
  portfolio: [join(root, "..", "cv-siddharth-kmp")],
};
// The only basenames an includeBuild(...) argument can resolve to that this
// graph also has a node for — "build-logic" (a repo's OWN convention plugins)
// is deliberately unmatched, the same exclusion gen-ops.mjs's VENDORED set
// makes for the same reason: it declares the ids, it does not consume them.
const REPO_BASENAMES = new Set(["kmp-build-logic", "kmp-toolkit", "kmp-app-template"]);

function scanIncludeBuild(dir) {
  const settingsPath = join(dir, "settings.gradle.kts");
  if (!existsSync(settingsPath)) return [];
  const text = readFileSync(settingsPath, "utf8");
  const deps = new Set();
  for (const m of text.matchAll(/includeBuild\(\s*"([^"]+)"/g)) {
    const dep = basename(m[1]);
    if (REPO_BASENAMES.has(dep)) deps.add(dep);
  }
  return [...deps];
}

let anySiblingFound = false;
const scannedIncludeBuild = [];
const scannedConsumers = new Set();
for (const [consumer, dirs] of Object.entries(CANDIDATE_DIRS)) {
  const dir = dirs.find((candidate) => existsSync(join(candidate, "settings.gradle.kts")));
  if (!dir) continue;
  anySiblingFound = true;
  scannedConsumers.add(consumer);
  for (const dep of scanIncludeBuild(dir)) if (dep !== consumer) scannedIncludeBuild.push([consumer, dep]);
}

let committedIncludeBuild = [];
if (existsSync(graphOut)) {
  const prev = readFileSync(graphOut, "utf8");
  const m = /export const includeBuildPairs = (\[[\s\S]*?\]) as const;/.exec(prev);
  if (m) committedIncludeBuild = JSON.parse(m[1]);
}
// A readable settings file replaces only that consumer's previous edges.
// Missing inputs keep their measured edges even when other siblings were scanned.
const includeBuildPairs = anySiblingFound
  ? [...scannedIncludeBuild, ...committedIncludeBuild.filter(([consumer]) => !scannedConsumers.has(consumer))]
  : committedIncludeBuild;
for (const [from, to] of includeBuildPairs) add(from, to, "includeBuild", "measured", `${from}/settings.gradle.kts`);

/* ── Emit systemGraph.ts ──────────────────────────────────────────────── */

const generatedAt = new Date().toISOString().slice(0, 10);

const graphBanner =
  "// AUTO-GENERATED by scripts/gen-system-graph.mjs — do not edit by hand.\n" +
  "// Every repo, employer, writing series, distribution channel and room/corpus\n" +
  "// surface on this site, and how they measurably or declaredly connect. See the\n" +
  "// generator for what each edge kind means and where it comes from.\n" +
  "// Run `npm run gen:system-graph` to refresh.\n";

writeFileSync(
  graphOut,
  graphBanner +
    `export type SystemNodeKind = "repo" | "employer" | "series" | "surface" | "channel";\n` +
    `export interface SystemNode { id: string; kind: SystemNodeKind; label: string }\n\n` +
    `export type SystemEdgeKind = "includeBuild" | "born-from" | "ships" | "runs-here" | "extracted-from" | "operates" | "rebuilds" | "feeds-data";\n` +
    `export type SystemEdgeEvidence = "measured" | "declared";\n` +
    `export interface SystemEdge { from: string; to: string; kind: SystemEdgeKind; evidence: SystemEdgeEvidence; detail?: string; url?: string }\n\n` +
    `export interface SystemGraph { generatedAt: string; nodes: SystemNode[]; edges: SystemEdge[] }\n\n` +
    `export const systemGraph: SystemGraph = ${JSON.stringify({ generatedAt, nodes, edges }, null, 2)};\n\n` +
    `// The sibling-scanned half of \`includeBuild\`. Each consumer with missing\n` +
    `// settings keeps its last committed edges; readable settings replace them.\n` +
    `export const includeBuildPairs = ${JSON.stringify(includeBuildPairs)} as const;\n\n` +
    `// The sibling-scanned half of \`feeds-data\` (E3). Missing profile scripts\n` +
    `// keep the last committed file list.\n` +
    `export const feedsDataFiles = ${JSON.stringify(feedsDataFiles)} as const;\n`,
);

/* ── Reader: the "In the system" strip ───────────────────────────────────
 * Kept here (not just in the generator) so ProjectDetail.tsx and the
 * homepage cards read one function instead of re-deriving the same four
 * groups from raw edges twice.
 */
console.log(
  `[gen-system-graph] ${nodes.length} nodes, ${edges.length} edges` +
    (anySiblingFound ? "" : " (kept committed includeBuild edges — sibling repos not found)"),
);

/* ── storyMap.ts: a curated projection, with computed layout ─────────── */

const GREEN = "#3ddc84";
const CYAN = "#5ee6ff";
const PURPLE = "#8f74ff";
const ORANGE = "#f0883e";

// Declared: hand-curated, same footing as RELATED_SERIES — which of everything
// on this site earns a place on the storyboard, and how big/what colour it
// reads as. `sid` is the hub every layer is measured from.
const STORY_MANIFEST = [
  { id: "sid", label: "SID", sub: "prototype → platform", r: 26, color: GREEN, target: "#top" },
  { id: "work", label: "Case studies", sub: "the numbers", r: 15, color: GREEN, target: "#work" },
  { id: "doori", label: "Doori", sub: "5 platforms", r: 14, color: GREEN, target: "#project/doori" },
  { id: "gaddi", label: "Gaddi", sub: "live web build", r: 12, color: GREEN, target: "#project/gaddi" },
  { id: "paymentslab-kmp", label: "PaymentsLab-KMP", sub: "gateway lab", r: 12, color: GREEN, target: "#project/paymentslab-kmp" },
  { id: "candidai", label: "Candidai", sub: "25-module KMP", r: 12, color: GREEN, target: "#project/candidai" },
  { id: "stutter", label: "STUTTER", sub: "time-loop game", r: 12, color: GREEN, target: "#project/stutter" },
  { id: "portfolio", label: "Portfolio", sub: "this build, twice", r: 12, color: GREEN, target: "#project/portfolio" },
  // sinc-p and kmp-family: the two registry projects the constellation was
  // missing (storyMap.test.ts pins coverage to every projects[].slug).
  // sinc-p wires only to the hub — it is a Next.js + Postgres campus
  // platform, not a KMP sibling, mirroring blueprintData.ts's own "no
  // foundation edge" choice for the same project.
  { id: "sinc-p", label: "SINC-P", sub: "campus platform", r: 12, color: GREEN, target: "#project/sinc-p" },
  { id: "kmp-family", label: "KMP toolkit family", sub: "shared build logic", r: 13, color: GREEN, target: "#project/kmp-family" },
  // The 2026-12 additions (storyMap.test.ts pins every registry slug). outbox-demo hangs off the
  // KMP family because its sync layer reuses kmp-toolkit's offline-outbox; the three agent projects
  // hang off the harness; unreal-builder also inherits Stutter's verification gates.
  { id: "outbox-demo", label: "Outbox demo", sub: "offline-first field app", r: 12, color: GREEN, target: "#project/outbox-demo" },
  { id: "agent-harness", label: "Agent harness", sub: "one layer, three CLIs", r: 12, color: PURPLE, target: "#project/agent-harness" },
  { id: "github-repo-finder", label: "GithubRepoFinder", sub: "early app", r: 10, color: GREEN, target: "#project/github-repo-finder" },
  { id: "unreal-builder", label: "unreal-builder", sub: "scaffold", r: 10, color: PURPLE, target: "#project/unreal-builder" },
  { id: "harness-eval", label: "harness-eval", sub: "pre-release", r: 10, color: PURPLE, target: "#project/harness-eval" },
  { id: "experience", label: "Experience", r: 11, color: CYAN, target: "#experience" },
  { id: "skills", label: "Skills", r: 11, color: CYAN, target: "#skills" },
  { id: "the-loopdown", label: "The Loopdown", sub: "field notes", r: 15, color: PURPLE, target: "#loopdown" },
  { id: "books", label: "Books Before Bros", sub: "the origin blog", r: 13, color: ORANGE, target: BOOKS_BEFORE_BROS.url },
  { id: "chat", label: "Ask my AI", sub: "knows all of this", r: 13, color: CYAN, target: "chat" },
  { id: "blueprint", label: "Blueprint Room", sub: "infinite canvas", r: 12, color: ORANGE, target: "#blueprint" },
  // T7: the two nodes trove-map.md adds — real public proof (merged upstream
  // PRs) and the systems that keep the rest of this honest, both previously
  // missing from the constellation entirely.
  { id: "oss", label: "Open source", sub: `${upstreamMergedPRs + mifosMergedPRs} merged upstream`, r: 12, color: CYAN, target: "#source" },
  { id: "ops", label: "Systems I run", r: 11, color: CYAN, target: "#ops" },
];

// Declared wiring: hub feeds everything; the work feeds the writing; the
// writing descends from the blog; the AI has read the lot; the KMP family
// feeds every app built on it (same set blueprintData.ts's ARROWS already
// draws); sinc-p wires only to the hub (see the STORY_MANIFEST note above).
const DECLARED_WIRES = [
  ["sid", "work"], ["sid", "doori"], ["sid", "gaddi"], ["sid", "paymentslab-kmp"],
  ["sid", "candidai"], ["sid", "stutter"], ["sid", "portfolio"],
  ["sid", "sinc-p"], ["sid", "kmp-family"],
  ["sid", "outbox-demo"], ["sid", "agent-harness"], ["sid", "github-repo-finder"], ["sid", "unreal-builder"], ["sid", "harness-eval"],
  ["kmp-family", "outbox-demo"], ["agent-harness", "harness-eval"], ["agent-harness", "unreal-builder"], ["stutter", "unreal-builder"],
  ["sid", "experience"], ["sid", "skills"], ["sid", "the-loopdown"], ["sid", "chat"],
  ["doori", "the-loopdown"], ["work", "the-loopdown"], ["books", "the-loopdown"],
  ["doori", "gaddi"], ["gaddi", "paymentslab-kmp"], ["paymentslab-kmp", "candidai"], ["candidai", "stutter"],
  ["kmp-family", "doori"], ["kmp-family", "gaddi"], ["kmp-family", "paymentslab-kmp"],
  ["kmp-family", "candidai"], ["kmp-family", "portfolio"],
  ["chat", "the-loopdown"], ["chat", "work"],
  ["sid", "blueprint"],
  // T7 wires (declared): the hub reaches both new nodes directly, and
  // Candidai's public open-source rows are its own separate thread off oss.
  ["sid", "oss"], ["sid", "ops"], ["candidai", "oss"],
];

// Measured wiring: pulled straight from the graph's own `runs-here` edges,
// restricted to the projects the constellation already draws — real proof
// that a project ships live on this exact site, not editorial wiring.
const storyIds = new Set(STORY_MANIFEST.map((n) => n.id));
const MEASURED_WIRES = edges
  .filter((e) => e.kind === "runs-here" && e.to === "portfolio" && storyIds.has(e.from) && e.from !== "portfolio")
  .map((e) => [e.from, "portfolio"]);

const seenWire = new Set();
const STORY_EDGES = [];
const EDGE_KIND = {};
for (const [a, b] of [...DECLARED_WIRES, ...MEASURED_WIRES]) {
  const key = `${a}->${b}`;
  if (seenWire.has(key)) continue;
  seenWire.add(key);
  STORY_EDGES.push([a, b]);
  EDGE_KIND[key] = MEASURED_WIRES.some(([x, y]) => x === a && y === b) ? "measured" : "declared";
}

// Layout: BFS layers from "sid" (a longest-path layering — every node's layer
// is the length of the shortest chain of declared/measured wiring back to the
// hub), computed, never hand-placed. Layer 1 spreads evenly by angle around
// the hub; every layer after inherits its angle from wherever its own
// already-placed neighbours landed, so a chain reads as radiating outward
// instead of doubling back across the hub.
const adjacency = new Map(STORY_MANIFEST.map((n) => [n.id, new Set()]));
for (const [a, b] of STORY_EDGES) { adjacency.get(a)?.add(b); adjacency.get(b)?.add(a); }

const layer = new Map([["sid", 0]]);
{
  const queue = ["sid"];
  while (queue.length) {
    const cur = queue.shift();
    for (const next of adjacency.get(cur) ?? []) {
      if (layer.has(next)) continue;
      layer.set(next, layer.get(cur) + 1);
      queue.push(next);
    }
  }
}

const CENTER = { x: 0.5, y: 0.46 };
const pos = new Map([["sid", { ...CENTER }]]);
const maxLayer = Math.max(...layer.values());
const round = (n) => Math.round(n * 10000) / 10000;
for (let L = 1; L <= maxLayer; L++) {
  const idsInLayer = STORY_MANIFEST.map((n) => n.id).filter((id) => layer.get(id) === L);
  const rx = 0.26 + (L - 1) * 0.14;
  const ry = 0.22 + (L - 1) * 0.12;
  idsInLayer.forEach((id, i) => {
    const parents = [...(adjacency.get(id) ?? [])].filter((p) => (layer.get(p) ?? Infinity) < L);
    let angle;
    if (parents.length && parents.some((p) => pos.has(p) && p !== "sid")) {
      // Radiate outward along the average direction of already-placed,
      // non-hub neighbours (the hub sits at the centre, so its own direction
      // is undefined and would collapse every first-ring angle to the same
      // spot).
      const placed = parents.filter((p) => pos.has(p) && p !== "sid");
      const avg = placed.reduce((acc, p) => acc + Math.atan2(pos.get(p).y - CENTER.y, pos.get(p).x - CENTER.x), 0) / placed.length;
      angle = avg;
    } else {
      // First ring: no meaningful parent direction, so spread evenly.
      angle = -Math.PI / 2 + (2 * Math.PI * i) / idsInLayer.length;
    }
    const x = round(Math.min(0.9, Math.max(0.1, CENTER.x + rx * Math.cos(angle))));
    const y = round(Math.min(0.84, Math.max(0.12, CENTER.y + ry * Math.sin(angle))));
    pos.set(id, { x, y });
  });
}

const storyNodes = STORY_MANIFEST.map((n) => ({ ...n, ...pos.get(n.id) }));

const storyBanner =
  "// AUTO-GENERATED by scripts/gen-system-graph.mjs — do not edit by hand.\n" +
  "//\n" +
  "// The Storyboard's constellation. NODES' colour/label/target manifest and\n" +
  "// which pairs wire together (EDGES) are curated here in the generator, same\n" +
  "// footing as connections.ts's RELATED_SERIES; x/y is computed by BFS layering\n" +
  "// from \"sid\" rather than hand-placed, so two labels can no longer land on top\n" +
  "// of each other just because someone picked close-together numbers.\n" +
  "//\n" +
  "// EDGE_KIND says which edges are measured (pulled straight from\n" +
  "// systemGraph.ts's own `runs-here` facts) vs declared (editorial wiring) —\n" +
  "// /map renders them solid vs dashed and its legend explains which is which.\n" +
  "//\n" +
  "// StoryMap.tsx re-exports all three original names, so importers keep their\n" +
  "// old path; the extra EDGE_KIND export is additive.\n";

writeFileSync(
  storyOut,
  storyBanner +
    `export type StoryNode = {\n` +
    `  id: string;\n` +
    `  label: string;\n` +
    `  sub?: string;\n` +
    `  x: number; // normalized 0..1\n` +
    `  y: number;\n` +
    `  r: number;\n` +
    `  color: string;\n` +
    `  target: string; // "#hash", external url, or "chat"\n` +
    `};\n\n` +
    `export const NODES: StoryNode[] = ${JSON.stringify(storyNodes, null, 2)};\n\n` +
    `export const EDGES: [string, string][] = ${JSON.stringify(STORY_EDGES)};\n\n` +
    `/** "measured" edges are read straight from systemGraph.ts's own runs-here\n` +
    ` *  facts; "declared" edges are curated wiring — the same distinction\n` +
    ` *  systemGraph.ts's own edges carry, extended to the constellation. */\n` +
    `export const EDGE_KIND: Record<string, "measured" | "declared"> = ${JSON.stringify(EDGE_KIND, null, 2)};\n`,
);

console.log(`[gen-system-graph] storyMap: ${storyNodes.length} nodes, ${STORY_EDGES.length} edges (${MEASURED_WIRES.length} measured)`);
