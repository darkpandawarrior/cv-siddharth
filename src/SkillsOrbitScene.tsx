import { Suspense, useRef, useState } from "react";
import { SceneActivity } from "./SceneActivity.tsx";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import { Vector3 } from "three";
import { skills } from "./data/profile.ts";
import { readToken } from "./themeColor";
import { useStudioModel } from "./three/models.ts";
import { StudioRig } from "./three/StudioRig.tsx";
import type { Mesh } from "three";
import { declutter, type Candidate } from "./world/labels.ts";

/**
 * The skill cloud as an orbiting word-sphere — every chip from the flat
 * cloud, distributed on a Fibonacci sphere, spinning slowly, draggable.
 * Clicking a word toggles that word's group filter (same state as the
 * buttons below). DOM labels via drei Html — house pattern, no font loading.
 */

// The two scene-token entries are resolved at call time (readToken, never a
// frozen module-scope literal) so they follow a theme swap like every other
// scene colour; the other three are their own categorical hues, untouched by
// the CAL-1/scene-token sweep.
const GROUP_COLOR_LITERAL: Record<string, string> = {
  "Platform & Systems": "#8ff0b4",
  "Security & Ops": "#f0883e",
  "Leadership & Process": "#c9a7ff",
};
function groupColor(group: string): string {
  if (group === "UI & Architecture") return readToken("--color-signal", "#3ddc84");
  if (group === "Concurrency & Data") return readToken("--color-probe", "#5ee6ff");
  return GROUP_COLOR_LITERAL[group] ?? readToken("--color-signal", "#3ddc84");
}

const WORDS = skills.flatMap((s) => s.items.map((item) => ({ item, group: s.group })));

// Fibonacci sphere: even spread without clumping at the poles.
const POINTS = WORDS.map((w, i) => {
  const n = WORDS.length;
  const y = 1 - (i / (n - 1)) * 2;
  const r = Math.sqrt(1 - y * y);
  const theta = i * Math.PI * (3 - Math.sqrt(5));
  const R = 2.35;
  return { ...w, pos: [Math.cos(theta) * r * R, y * R * 0.82, Math.sin(theta) * r * R] as [number, number, number] };
});

// signal-marker.glb's own longest half-extent — see FoundationGraphScene's
// identical constant for how it was measured.
const MARKER_UNIT_RADIUS = 0.17;
const MARKER_R = 0.05;

/** The shared faceted marker, one per skill point — cached across this
 *  scene, StoryMapScene and FoundationGraphScene (useLoader dedupes by URL). */
function SkillMarker({ pos, color }: { pos: [number, number, number]; color: string }) {
  const marker = useStudioModel("signal-marker");
  const geometry = (marker.scene.children[0] as Mesh)?.geometry;
  const scale = MARKER_R / MARKER_UNIT_RADIUS;
  return (
    <mesh position={pos} scale={scale}>
      {geometry ? <primitive object={geometry} attach="geometry" /> : <sphereGeometry args={[MARKER_UNIT_RADIUS, 12, 12]} />}
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.4} metalness={0.4} roughness={0.3} />
    </mesh>
  );
}

/** The bevel-inset gem-cut icosphere core (scripts/blender/skills-core.py) —
 *  replaces the old faint wireframe sphereGeometry(2.35,18,12) anchor. Its
 *  own studio-orbit.py materials ship baked into the GLB, so this renders
 *  the loaded scene as-is rather than overriding a material. */
function SkillsCore() {
  const { scene } = useStudioModel("skills-core");
  return <primitive object={scene} />;
}

// Re-checked on an interval, not every frame — same 150ms cadence the atlas
// lane's label-collision check uses for the same reason (O(n) at 30 points is
// fine, a per-frame React state churn isn't).
const FACING_CHECK_INTERVAL = 0.15;

// Mono 12px button, "3px 9px" padding + 1px border each side (SkillMarker's
// own <Html> style below) — close enough to the real rendered box without
// measuring a DOM ref per label every check, swap for a measured
// offsetWidth/offsetHeight (WorldLabels.tsx's own approach) if a label ever
// visibly over- or under-claims its box.
const CHAR_PX = 7.3;
const LABEL_PAD_PX = 20;
const LABEL_HEIGHT_PX = 24;
const scratchProject = new Vector3();

/**
 * Word-sphere labels overlap into an illegible pile without collision
 * awareness: 30 DOM labels rendered flat over the canvas, front and back
 * hemisphere alike, have no notion of "behind the sphere" OR of each other.
 * `<Html occlude>` depth-tests against rendered geometry, but the gem-cut
 * core's inset facets aren't a clean convex shell, so it doesn't reliably
 * hide the far side.
 *
 * Two passes, same split World's own label layer (world/labels.ts) uses:
 *   1. FACING — a point only becomes a candidate once it faces the camera
 *      (dot product of its direction from centre with the camera's direction
 *      is comfortably positive), the "only the near half talks" rule a word
 *      globe needs.
 *   2. DECLUTTER — reuses world/labels.ts's own pure `declutter` (same
 *      greedy nearest-first AABB pass the driving world uses for its ~27
 *      pills), fed this scene's projected screen boxes instead of writing a
 *      second collision checker. `depth` is repurposed as `-dot`, so the
 *      point most square-on to the camera always wins a collision — a real
 *      screen-space check, not just the facing threshold, which still let
 *      near-terminator labels pile up on each other after the sphere settled.
 * The coloured marker dot stays put either way — spinning the orbit still
 * shows where every skill lives, just not its text until it turns to face
 * you AND has room to say so.
 */
function Orbit({ active, onSelect, onSelectItem }: { active: string | null; onSelect: (group: string) => void; onSelectItem?: (item: string) => void }) {
  const [visible, setVisible] = useState<Set<string>>(() => new Set(POINTS.map((p) => p.item)));
  const lastCheck = useRef(0);
  const size = useThree((s) => s.size);
  // drei's <Html> mounts into `portal || events.connected || gl.domElement.parentNode`, and its mount
  // effect re-runs when that target changes. The first render sees one target and a later render sees
  // the connected event source, so each label built a second React root on the SAME element while the
  // first root's unmount was still queued. The queued unmount then removed a child the second root had
  // already cleared: an uncaught NotFoundError (removeChild) on `/`, reproduced under a 6x CPU
  // throttle on slow machines and not at all on fast ones. Labels wait until the target is settled.
  const labelTarget = useThree((s) => s.events.connected);

  useFrame(({ clock, camera }) => {
    if (clock.elapsedTime - lastCheck.current < FACING_CHECK_INTERVAL) return;
    lastCheck.current = clock.elapsedTime;
    const camLen = Math.hypot(camera.position.x, camera.position.y, camera.position.z) || 1;
    const candidates: Candidate[] = [];
    for (let i = 0; i < POINTS.length; i++) {
      const p = POINTS[i];
      const [x, y, z] = p.pos;
      const len = Math.hypot(x, y, z) || 1;
      const dot = (x * camera.position.x + y * camera.position.y + z * camera.position.z) / (len * camLen);
      // A wide margin past the true silhouette (dot > 0): 30 labels at
      // equator-hemisphere density (dot > -0.08, ~17 shown) still piled into
      // an unreadable cluster near the sphere's screen-space centre. Capping
      // to the near cap keeps only the dozen or so facing the viewer head-on
      // as declutter candidates; the rest reveal themselves as the sphere is
      // dragged around.
      if (dot <= 0.35) continue;
      scratchProject.set(x, y, z).project(camera);
      candidates.push({
        index: i,
        kind: "project",
        x: (scratchProject.x * 0.5 + 0.5) * size.width,
        y: (1 - (scratchProject.y * 0.5 + 0.5)) * size.height,
        depth: -dot,
        width: p.item.length * CHAR_PX + LABEL_PAD_PX,
        height: LABEL_HEIGHT_PX,
      });
    }
    const drawn = declutter(candidates);
    const next = new Set(drawn.map((i) => POINTS[i].item));
    setVisible((prev) => (prev.size === next.size && [...prev].every((k) => next.has(k)) ? prev : next));
  });

  return (
    <group>
      <Suspense fallback={null}>
        <SkillsCore />
      </Suspense>
      {POINTS.map((p) => {
        const color = groupColor(p.group);
        const dim = active !== null && active !== p.group;
        return (
          <group key={p.item}>
            <Suspense fallback={null}>
              <SkillMarker pos={p.pos} color={color} />
            </Suspense>
            {labelTarget && visible.has(p.item) && (
              <Html position={p.pos} center distanceFactor={6.5} zIndexRange={[10, 0]}>
                <button
                  onClick={() => { onSelect(p.group); onSelectItem?.(p.item); }}
                  title={p.group}
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "12px",
                    whiteSpace: "nowrap",
                    cursor: "pointer",
                    color: dim ? "rgba(232,239,233,0.22)" : "#e8efe9",
                    background: dim ? "rgba(5,7,10,0.35)" : "rgba(5,7,10,0.6)",
                    padding: "3px 9px",
                    borderRadius: "999px",
                    border: `1px solid ${dim ? "rgba(36,48,41,0.4)" : `${color}66`}`,
                    transition: "color 0.25s, border-color 0.25s, background 0.25s",
                  }}
                >
                  {p.item}
                </button>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}

export default function SkillsOrbitScene({ active, onSelect, onSelectItem }: { active: string | null; onSelect: (group: string) => void; onSelectItem?: (item: string) => void }) {
  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position: [0, 0, 5.6], fov: 45 }}
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      style={{ position: "absolute", inset: 0 }}
      role="img"
      aria-label="3D orbit of every skill, grouped by category — drag to rotate, click a skill to filter"
    >
      <SceneActivity />
      <StudioRig />
      <OrbitControls enablePan={false} enableZoom={false} enableDamping={false} />
      <Orbit active={active} onSelect={onSelect} onSelectItem={onSelectItem} />
    </Canvas>
  );
}
