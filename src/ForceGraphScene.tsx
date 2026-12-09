import { useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Line, Html, OrbitControls } from "@react-three/drei";
import { SceneActivity } from "./SceneActivity.tsx";
import { readToken } from "./themeColor.ts";
import { forceLayout3d, neighbourhood } from "./lib/forceLayout3d.ts";
import type { ForceGraphData } from "./data/forceGraphData.ts";

/**
 * Interactive 3D relationship graph. The layout is computed once, seeded and
 * run to rest (see lib/forceLayout3d.ts), so the picture is identical on every
 * load and under reduced motion, where the only difference is that nothing
 * auto-rotates. Hover or select a node to light its neighbourhood. Colours come
 * from theme tokens through readToken(), never literals.
 */

const R_BY_WEIGHT: Record<number, number> = { 1: 0.07, 2: 0.15, 3: 0.2 };

function Graph({
  data, activeId, onActive, onSelect,
}: {
  data: ForceGraphData;
  activeId: string | null;
  onActive: (id: string | null) => void;
  onSelect: (id: string) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const layout = useMemo(() => forceLayout3d(data.nodes, data.edges, { seed: data.nodes.map((n) => n.id).join("|"), radius: 3.1 }), [data]);
  const focus = hover ?? activeId;
  const near = useMemo(() => (focus ? neighbourhood(focus, data.edges) : null), [focus, data.edges]);
  const colour = (group: string) => {
    const g = data.groups[group];
    return readToken(g.token, g.fallback);
  };
  // Labels: the busiest few nodes always, plus whatever is hovered or selected and its neighbours.
  // Showing every weighted node piled labels on top of each other in the dense centre.
  const hubs = useMemo(() => {
    const deg = new Map<string, number>();
    for (const e of data.edges) {
      deg.set(e.from, (deg.get(e.from) ?? 0) + 1);
      deg.set(e.to, (deg.get(e.to) ?? 0) + 1);
    }
    return new Set([...deg.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id));
  }, [data.edges]);
  const lineColour = readToken("--color-line", "#262e2b");
  const litColour = readToken("--color-accent", "#f2a13d");

  // One LineSegments for every idle edge: 100+ separate <Line>s would be 100+ draw calls.
  const idle = useMemo(() => {
    const arr: number[] = [];
    for (const e of data.edges) {
      const a = layout[e.from], b = layout[e.to];
      if (!a || !b) continue;
      if (near && near.has(e.from) && near.has(e.to) && (e.from === focus || e.to === focus)) continue;
      arr.push(...a, ...b);
    }
    return new Float32Array(arr);
  }, [data.edges, layout, near, focus]);

  return (
    <group>
      <lineSegments key={idle.length}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[idle, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color={lineColour} transparent opacity={near ? 0.25 : 0.7} />
      </lineSegments>
      {focus &&
        data.edges
          .filter((e) => (e.from === focus || e.to === focus) && layout[e.from] && layout[e.to])
          .map((e) => (
            <Line key={`${e.from}>${e.to}`} points={[layout[e.from], layout[e.to]]} color={litColour} lineWidth={2} />
          ))}
      {data.nodes.map((n) => {
        const pos = layout[n.id];
        const isFocus = focus === n.id;
        const dim = !!near && !near.has(n.id);
        const r = R_BY_WEIGHT[n.weight ?? 1] ?? 0.07;
        const c = colour(n.group);
        const showLabel = near ? near.has(n.id) : hubs.has(n.id);
        return (
          <group
            key={n.id}
            position={pos}
            onPointerOver={(e) => { e.stopPropagation(); setHover(n.id); document.body.style.cursor = "pointer"; }}
            onPointerOut={() => { setHover(null); document.body.style.cursor = "default"; }}
            onClick={(e) => { e.stopPropagation(); onActive(n.id); onSelect(n.id); }}
          >
            <mesh scale={isFocus ? 1.5 : 1}>
              <sphereGeometry args={[r, 20, 20]} />
              <meshStandardMaterial color={c} emissive={c} emissiveIntensity={isFocus ? 0.9 : 0.2} metalness={0.3} roughness={0.35} transparent opacity={dim ? 0.2 : 1} />
            </mesh>
            {showLabel && (
              <Html center position={[0, -(r + 0.16), 0]} style={{ pointerEvents: "none" }}>
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "11px",
                    whiteSpace: "nowrap",
                    color: dim ? "color-mix(in srgb, var(--color-text) 30%, transparent)" : "var(--color-text)",
                    background: "color-mix(in srgb, var(--color-void) 70%, transparent)",
                    padding: "1px 6px",
                    borderRadius: "var(--radius-pill)",
                  }}
                >
                  {n.label}
                </span>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}

export default function ForceGraphScene(props: {
  data: ForceGraphData;
  activeId: string | null;
  onActive: (id: string | null) => void;
  onSelect: (id: string) => void;
  label: string;
  reduced: boolean;
}) {
  const { reduced, label, ...rest } = props;
  return (
    <Canvas
      dpr={[1, 1.5]}
      // Client-only (mounted via ClientOnly), so window exists. Narrow stages sit further back to keep every node in frame.
      camera={{ position: [0, 0, window.innerWidth < 640 ? 12 : 8.5], fov: 45 }}
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      style={{ position: "absolute", inset: 0 }}
      role="img"
      aria-label={label}
      onPointerMissed={() => rest.onActive(null)}
    >
      <SceneActivity />
      <OrbitControls enablePan={false} enableZoom={false} enableDamping dampingFactor={0.12} autoRotate={!reduced} autoRotateSpeed={0.6} />
      <hemisphereLight args={["#e2f4ed", "#18251f", 1.5]} />
      <directionalLight position={[2, 4, 5]} intensity={2} />
      <Graph {...rest} />
    </Canvas>
  );
}
