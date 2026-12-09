import { useEffect, useMemo, useState } from "react";
import { ClientOnly, Link } from "@tanstack/react-router";
import { Disclose } from "./Disclose.tsx";
import { Hydrate } from "@tanstack/react-start";
import { condition, visible } from "@tanstack/react-start/hydration";
import ForceGraphScene from "./ForceGraphScene.tsx";
import { neighbourhood } from "./lib/forceLayout3d.ts";
import type { ForceGraphData } from "./data/forceGraphData.ts";

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Low-end check: save-data, little memory or few cores gets the list alone. */
function isLowEnd(): boolean {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  return nav.connection?.saveData === true || (nav.deviceMemory !== undefined && nav.deviceMemory < 4) || (navigator.hardwareConcurrency ?? 8) < 4;
}

/**
 * A relationship graph with three parts that always agree: the 3D canvas
 * (capable devices), a grouped list of every node as real buttons (keyboard,
 * screen readers, low-end devices, no WebGL), and a readout naming what the
 * selected node connects to. Selecting in any one updates the other two.
 * Reduced motion still gets the 3D view, just without auto-rotation.
 */
export function ForceGraph({ data, title, summary, listLabel }: { data: ForceGraphData; title: string; summary: string; listLabel?: string }) {
  const [capable, setCapable] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (!isLowEnd() && supportsWebGL()) setCapable(true);
  }, []);

  const byId = useMemo(() => new Map(data.nodes.map((n) => [n.id, n])), [data]);
  const linked = useMemo(() => {
    if (!active) return [];
    return [...neighbourhood(active, data.edges)].filter((id) => id !== active).map((id) => byId.get(id)!).filter(Boolean);
  }, [active, data.edges, byId]);
  const activeNode = active ? byId.get(active) : undefined;
  const grouped = useMemo(
    () => Object.keys(data.groups).map((g) => ({ g, nodes: data.nodes.filter((n) => n.group === g) })).filter((x) => x.nodes.length),
    [data],
  );

  const LIST = (
      <div className="force-graph-list">
        {grouped.map(({ g, nodes }) => (
          <div key={g} role="group" aria-label={data.groups[g].label}>
            <p className="force-graph-group" aria-hidden="true">{data.groups[g].label}</p>
            <ul>
              {nodes.map((n) => (
                <li key={n.id}>
                  <button type="button" aria-pressed={active === n.id} onClick={() => setActive(active === n.id ? null : n.id)}>
                    {n.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
  );

  return (
    <figure className="force-graph" aria-label={title}>
      <div className={`force-graph-stage ${capable ? "is-3d" : ""}`}>
        <ClientOnly>
          <Hydrate when={condition(capable)} split fallback={null}>
            <Hydrate when={visible({ rootMargin: "200px" })} split fallback={null}>
              <ForceGraphScene data={data} activeId={active} onActive={setActive} onSelect={setActive} label={`${title}. ${summary}`} reduced={reduced} />
            </Hydrate>
          </Hydrate>
        </ClientOnly>
      </div>
      <ul className="force-graph-legend" aria-hidden="true">
        {Object.entries(data.groups).map(([k, g]) => (
          <li key={k}><span className="force-graph-swatch" style={{ background: `var(${g.token}, ${g.fallback})` }} />{g.label}</li>
        ))}
      </ul>
      <p className="force-graph-readout" aria-live="polite">
        {activeNode
          ? <>
              <strong>{activeNode.label}</strong> connects to {linked.length ? linked.map((n) => n.label).join(", ") : "nothing else"}.
              {activeNode.href && <>{" "}<Link to={activeNode.href as "/"} className="force-graph-open">Open {activeNode.label} &rarr;</Link></>}
              {" "}<button type="button" onClick={() => setActive(null)}>Clear</button>
            </>
          : "Select a node, in the picture or in the list, to see what it connects to."}
      </p>
      <figcaption className="sr-only">{summary}</figcaption>
      {listLabel ? <Disclose label={listLabel}>{LIST}</Disclose> : LIST}
    </figure>
  );
}
