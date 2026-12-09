/**
 * A small deterministic 3D force layout for the portfolio's relationship graphs.
 *
 * Why not d3-force-3d: these graphs have 10 to 60 nodes. A repulsion, spring
 * and centring loop of a few dozen lines settles them in milliseconds, adds no
 * dependency to the budgeted bundle, and, because it is seeded and run to rest
 * before the first frame, gives the SAME picture on every load and under
 * reduced motion. No pure module here imports three, so tests run without WebGL.
 */

export interface ForceNode { id: string; group: string; label: string; weight?: number; /** In-site route; when set the readout offers an Open link. */ href?: string }
export interface ForceEdge { from: string; to: string }
export type Vec3 = [number, number, number];

/** mulberry32: tiny seeded PRNG, so layouts never change between loads. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export interface LayoutOptions { iterations?: number; radius?: number; seed?: string }

/**
 * Returns a position per node id, scaled so the farthest node sits at `radius`.
 * Edges referencing unknown ids are ignored, never thrown on: generated data
 * can drift and a missing node should not blank a page.
 */
export function forceLayout3d(nodes: readonly ForceNode[], edges: readonly ForceEdge[], opts: LayoutOptions = {}): Record<string, Vec3> {
  const { iterations = 320, radius = 2.4, seed = "graph" } = opts;
  const n = nodes.length;
  const out: Record<string, Vec3> = {};
  if (n === 0) return out;
  const rand = rng(hashString(seed + ":" + n));
  const index = new Map(nodes.map((nd, i) => [nd.id, i]));
  const pos = nodes.map((): Vec3 => {
    // Uniform direction on a sphere, so no axis starts privileged.
    const u = rand() * 2 - 1;
    const t = rand() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    const r = 0.6 + rand() * 0.8;
    return [s * Math.cos(t) * r, u * r, s * Math.sin(t) * r];
  });
  const links = edges
    .map((e) => [index.get(e.from), index.get(e.to)] as const)
    .filter((l): l is readonly [number, number] => l[0] !== undefined && l[1] !== undefined && l[0] !== l[1]);
  const vel = nodes.map((): Vec3 => [0, 0, 0]);
  const rest = 1.2;
  for (let it = 0; it < iterations; it++) {
    const cool = 1 - it / iterations;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = pos[i][0] - pos[j][0], dy = pos[i][1] - pos[j][1], dz = pos[i][2] - pos[j][2];
        const d2 = dx * dx + dy * dy + dz * dz + 0.01;
        const f = 0.16 / d2;
        const d = Math.sqrt(d2);
        const fx = (dx / d) * f, fy = (dy / d) * f, fz = (dz / d) * f;
        vel[i][0] += fx; vel[i][1] += fy; vel[i][2] += fz;
        vel[j][0] -= fx; vel[j][1] -= fy; vel[j][2] -= fz;
      }
    }
    for (const [a, b] of links) {
      const dx = pos[b][0] - pos[a][0], dy = pos[b][1] - pos[a][1], dz = pos[b][2] - pos[a][2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
      const f = 0.05 * (d - rest);
      const fx = (dx / d) * f, fy = (dy / d) * f, fz = (dz / d) * f;
      vel[a][0] += fx; vel[a][1] += fy; vel[a][2] += fz;
      vel[b][0] -= fx; vel[b][1] -= fy; vel[b][2] -= fz;
    }
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        vel[i][k] += -pos[i][k] * 0.012; // gentle pull to the centre
        vel[i][k] *= 0.82; // damping
        pos[i][k] += vel[i][k] * (0.4 + 0.6 * cool);
      }
    }
  }
  let max = 0;
  for (const p of pos) max = Math.max(max, Math.hypot(p[0], p[1], p[2]));
  const scale = max > 0 ? radius / max : 1;
  nodes.forEach((nd, i) => {
    out[nd.id] = [pos[i][0] * scale, pos[i][1] * scale, pos[i][2] * scale];
  });
  return out;
}

/** Ids adjacent to `id`, including itself: the hover and focus neighbourhood. */
export function neighbourhood(id: string, edges: readonly ForceEdge[]): Set<string> {
  const set = new Set([id]);
  for (const e of edges) {
    if (e.from === id) set.add(e.to);
    if (e.to === id) set.add(e.from);
  }
  return set;
}
