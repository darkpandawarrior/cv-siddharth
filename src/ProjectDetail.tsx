import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, ArrowUpRight, X, ChevronLeft, ChevronRight, Share2, Check } from "lucide-react";
import { projects, sharedFoundation, type ProjectDetailData } from "./data/profile.ts";
import { galleries } from "./data/galleries.ts";
import { ScreenMarquee } from "./ScreenMarquee.tsx";
import { PROJECT_ORDER } from "./data/connections.ts";
import { FieldNotes, LessonNotes, SystemStrip } from "./FieldNotes.tsx";
import { openChat } from "./FloatingChat.tsx";
import { AnimatedMetric } from "./AnimatedMetric.tsx";
import { TiltCard } from "./TiltCard.tsx";
import { DeviceWall, AppManifestBadge } from "./DeviceWall.tsx";
import { ShowcaseFilm } from "./ShowcaseFilm.tsx";
// See App.tsx: the deep-link signal lives in the plain-data registry, so a
// project page linking into a lab does not have to ship the lab.
import { openLab, type LabKey } from "./data/labs.ts";
import { Link, useNavigate } from "@tanstack/react-router";
import { Picture } from "./Picture.tsx";
import { CompareSection } from "./Compare.tsx";
import { useSectionNav, classifyHash, prefersReducedMotion } from "./lib/navigation.ts";
import { pickOutcomeMetric, excludeOutcomeScreenshot } from "./lib/caseSpine.ts";
import { PipelineShowcase } from "./PipelineShowcase.tsx";
import { heavy } from "./lib/assetBase.ts";
import "./hero-studio.css";
import { resourceRows } from "./data/resourceDirectory.ts";
import { projectStats, projectStatsGeneratedAt } from "./data/projectStats.ts";
import { EvidenceChip } from "./EvidenceChip.tsx";
import { CiStrip } from "./CiStrip.tsx";
import { KmpAdoption } from "./KmpAdoption.tsx";
import { ForceGraph } from "./ForceGraph.tsx";
import { kmpForceGraph } from "./data/forceGraphData.ts";
import { GatewayCompare } from "./GatewayCompare.tsx";
import { RAILS_MERMAID } from "./data/rails.ts";
import { kmpGraph } from "./data/kmpGraph.ts";
import { touch } from "./lib/sessionRipple.ts";
import { useDensity, markEvidenceOpened, type Density } from "./lib/density.ts";

// Projects with a narrated showcase film under public/projects/<slug>/showcase/.
// Derived from the registry's own showcase flag, not a hand-typed list that
// can drift when a project's showcase status changes.
const FILM_PROJECTS = new Set(projects.filter((p) => p.showcase).map((p) => p.slug));

// Projects whose metrics band actually reads a value out of projectStats.ts
// (doori/paymentslab-kmp via lib/projectStatLine.ts, kmp-family straight off
// projectStats.foundation — see projects.ts's own metrics arrays). Gaddi is a
// projectStats.ts key too, but its metrics band is hand-typed prose that
// touches no projectStats value, so it stays out: the chip would otherwise
// cite a source none of the numbers on screen actually came from.
const PROJECT_STATS_METRICS = new Set(["doori", "paymentslab-kmp", "kmp-family"]);

// kmp-family: the module graph is a 3D force graph (ForceGraph), fed by the same generated
// kmpGraph the adoption matrix above it reads, so the two can never disagree.
const KMP_FORCE_GRAPH = kmpForceGraph();

// Project → its Lab Bench experiment.
const LAB_OF: Record<string, LabKey> = {
  doori: "modules",
  "paymentslab-kmp": "gateways",
  gaddi: "search-trees",
  candidai: "fanout",
  stutter: "replay",
};

/** "Next build" pager — project pages loop into each other instead of dead-ending. */
function NextProject({ slug }: { slug: string }) {
  const i = PROJECT_ORDER.indexOf(slug);
  if (i === -1) return null;
  const next = projects.find((p) => p.slug === PROJECT_ORDER[(i + 1) % PROJECT_ORDER.length]);
  if (!next) return null;
  return (
    <section className="border-t border-line bg-surface print:hidden">
      <div className="mx-auto max-w-5xl px-6 py-10">
        <Link
          to="/project/$slug"
          params={{ slug: next.slug }}
          className="panel card-elevated group flex items-center justify-between gap-4 p-6 transition hover:border-accent/50"
        >
          <div>
            <p className="kicker-accent">next build</p>
            <p className="font-display mt-1 text-xl font-bold transition group-hover:text-accent">{next.name}</p>
            <p className="mt-1 text-sm text-zinc-400">{next.tagline}</p>
          </div>
          <span className="text-2xl text-accent transition group-hover:translate-x-1.5">→</span>
        </Link>
      </div>
    </section>
  );
}

/** Adds `.revealed` to `.reveal` children as they scroll into view. */
function useScrollReveal(dep: unknown) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const nodes = root.current?.querySelectorAll<HTMLElement>(".reveal");
    if (!nodes?.length) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add("revealed")),
      { rootMargin: "0px 0px -10% 0px", threshold: 0.1 },
    );
    nodes.forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [dep]);
  return root;
}

/** Plays a muted video only while it's on screen — alive, but light. */
function AutoVideo({ src, caption }: { src: string; caption: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) v.play().catch(() => {});
        else v.pause();
      },
      { threshold: 0.4 },
    );
    io.observe(v);
    return () => io.disconnect();
  }, []);
  return (
    <figure className="float-soft">
      <div className="device glow-pulse">
        <video ref={ref} src={src} muted loop playsInline preload="metadata" className="block w-full" />
      </div>
      <figcaption className="mt-3 text-center text-xs text-muted">{caption}</figcaption>
    </figure>
  );
}

// mermaid's `initialize()` sets GLOBAL config that `render()` then reads, and
// neither is reentrant — two <Mermaid> instances mounting together (e.g.
// /project/kmp-family's "architecture" diagram alongside its "every module"
// one) call initialize-then-render concurrently, so one's initialize() can
// still be in flight when the other's render() reads it, or one's rendered
// nodes land in the wrong output. Under load this interleaves for real
// (e2e/project-depth.spec.ts's Mermaid node-count test: exact under
// isolation, inflated by the OTHER diagram's node count under the full
// suite). One shared queue makes every initialize+render pair on the page
// run start-to-finish before the next begins.
let mermaidQueue: Promise<unknown> = Promise.resolve();

/** Renders a Mermaid diagram, dark-themed. mermaid is dynamically imported so
 *  it stays out of the main bundle (loads only on project detail pages). */
function Mermaid({ code, id, accent = "#3ddc84", card = "#10231a" }: { code: string; id: string; accent?: string; card?: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let alive = true;
    const run = mermaidQueue.then(async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "loose",
          theme: "base",
          flowchart: { htmlLabels: true, curve: "basis", padding: 12 },
          themeVariables: {
            fontFamily: "Inter, system-ui, sans-serif",
            background: "#171e1a",
            primaryColor: card,
            primaryBorderColor: accent,
            primaryTextColor: "#e8efe9",
            lineColor: accent,
            secondaryColor: "#0f1512",
            tertiaryColor: "#0f1512",
            clusterBkg: "#0f1512",
            clusterBorder: "#243029",
          },
        });
        const { svg } = await mermaid.render(id, code);
        if (alive) setSvg(svg);
      } catch {
        /* ignore render errors — diagram simply won't show */
      }
    });
    mermaidQueue = run;
    return () => { alive = false; };
  }, [code, id, accent, card]);
  if (!svg) return null;
  return <div className="mermaid-wrap flex justify-center overflow-x-auto" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** One architecture diagram. When it carries a `compactCode`, that shows first and a button swaps in
 *  the full diagram (the full one is evidence, so it stays one click away, never removed). */
function DiagramCard({ diagram, id, accent, card }: { diagram: { title: string; code: string; compactCode?: string; fullLabel?: string }; id: string; accent?: string; card?: string }) {
  const [showAll, setShowAll] = useState(false);
  const compact = diagram.compactCode !== undefined;
  const code = compact && !showAll ? diagram.compactCode! : diagram.code;
  return (
    <div className="panel reveal card-elevated p-5">
      <h3 className="mb-4 text-sm font-semibold text-zinc-200">{diagram.title}</h3>
      {/* The mode is part of the id: mermaid.render() wants a fresh element id per render. */}
      <Mermaid code={code} id={`${id}-${compact && !showAll ? "top" : "all"}`} accent={accent} card={card} />
      {compact && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="mt-4 rounded-full border border-line px-4 py-2 text-sm font-semibold text-zinc-300 transition hover:border-accent hover:text-accent"
        >
          {showAll ? "Show fewer" : (diagram.fullLabel ?? "Show all")}
        </button>
      )}
    </div>
  );
}

/** Share the project via its SSR'd /project/<slug> route — the URL whose
 *  canonical + OG card are this project's own. Uses the native share sheet on
 *  mobile, clipboard everywhere else. */
function ShareProject({ slug, name }: { slug: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const onShare = async () => {
    // Computed on click, not at render time — `window` isn't available during SSR.
    const url = `${window.location.origin}/project/${slug}`;
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ title: name, url });
        return;
      } catch {
        /* user dismissed — fall through to copy */
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked — nothing else to do */
    }
  };
  return (
    <button
      onClick={onShare}
      className="inline-flex items-center gap-1.5 rounded-full border border-line px-4 py-2 text-sm font-semibold text-zinc-300 transition hover:border-accent hover:text-accent"
      aria-live="polite"
    >
      {copied ? <Check size={14} /> : <Share2 size={14} />} {copied ? "Link copied" : "Share"}
    </button>
  );
}

/** Section eyebrow + heading, matching the homepage's "// label" rhythm. */
function SectionHeader({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="reveal mb-8">
      <p className="section-eyebrow mb-2">// {eyebrow}</p>
      <h2 className="font-display text-h2 font-bold tracking-tight">{title}</h2>
    </div>
  );
}

/** Problem → decision → result, the 30-second version placed directly under
 * the marquee — the "How it works" grid below stays the full detail for a
 * reader who wants it; this is the version that used to not exist. Same
 * pattern as the file's other single-use local components (NextProject,
 * AutoVideo, SectionHeader) — no new file for one component used once. */
function CaseSpine({
  d,
  slug,
  accent,
  filmAnchor,
}: {
  d: ProjectDetailData;
  slug: string;
  accent?: string;
  filmAnchor?: string;
}) {
  if (!d.problem || !d.decision || !d.outcome) return null;
  const metric = pickOutcomeMetric(d);
  // Through the asset base like every other screenshot on the page: these live on the
  // Pages origin, so a bare /projects/... path 404s on Vercel (every project page had
  // its evidence picture broken this way after the asset offload).
  const shot = d.outcomeScreenshot ? heavy(`/projects/${slug}/screenshots/${d.outcomeScreenshot}`) : undefined;

  return (
    <section className="border-b border-line bg-surface">
      <div className="section-y mx-auto max-w-5xl px-6">
        <SectionHeader eyebrow="case study" title="The short version" />
        <div className="reveal grid gap-8 lg:grid-cols-3 lg:gap-6">
          <div>
            <p className="brief-label">The problem</p>
            <p className="mt-3 text-sm leading-relaxed text-zinc-300">{d.problem}</p>
          </div>
          <div>
            <p className="brief-label">The decision</p>
            <p className="mt-3 text-sm leading-relaxed text-zinc-300">{d.decision}</p>
          </div>
          <div>
            <p className="brief-label">The result</p>
            <p className="mt-3 text-sm leading-relaxed text-zinc-300">{d.outcome}</p>
            {metric && (
              <p className="font-display mt-3 text-3xl font-bold" style={{ color: accent ?? "var(--color-accent)" }}>
                {metric.value} <span className="text-sm font-normal text-muted">{metric.label}</span>
              </p>
            )}
            {filmAnchor && (
              <a href={filmAnchor} className="mt-2 inline-block text-xs text-accent hover:underline">
                Watch the two-minute tour ↓
              </a>
            )}
          </div>
        </div>
        {shot && (
          // Contained, never cropped or upscaled: the outcome shots range from a 411x891
          // phone capture to a 2560x1440 desktop one, and object-cover at w-full turned
          // the portrait ones into a giant crop of their top third.
          <div className="reveal mt-8 flex h-96 items-center justify-center overflow-hidden rounded-2xl border border-line bg-ink/60 [&_picture]:contents">
            <Picture src={shot} alt={`Evidence: ${d.outcome}`} className="max-h-full max-w-full object-contain" />
          </div>
        )}
      </div>
    </section>
  );
}

/** idea-atlas.md#PATH-2: FOCUS by default; visiting two other project pages
 *  this session offers GUIDED; opening an evidence link unlocks ANALYST; a
 *  manual "show everything" toggle always wins. The body is a real
 *  DOM-present `<details>` (open only for ANALYST/override) so SSR, print
 *  and no-JS readers get the full sentence regardless of session state —
 *  the summary line is what actually changes with density, and it's always
 *  visible either way. */
function EarnedDepth({
  slug,
  name,
  stackCount,
  resourceCount,
  foundationCount,
  connectedCount,
}: {
  slug: string;
  name: string;
  stackCount: number;
  resourceCount: number;
  foundationCount: number;
  connectedCount: number;
}) {
  const [override, setOverride] = useState<Density | undefined>(undefined);
  const level = useDensity(slug, override);
  const summary =
    level === "ANALYST"
      ? "Analyst view"
      : level === "GUIDED"
        ? "You've explored other builds this session. Open the full analyst view."
        : "Go deeper";
  const foundationClause =
    foundationCount > 0
      ? `, and shares ${foundationCount} shared foundation${foundationCount === 1 ? "" : "s"} with ${connectedCount} other build${connectedCount === 1 ? "" : "s"}`
      : "";

  return (
    <div className="mx-auto max-w-5xl px-6 py-3 print:hidden" data-density={level}>
      <details open={level === "ANALYST"}>
        <summary className="cursor-pointer text-xs font-semibold text-accent underline-offset-2 hover:underline">{summary}</summary>
        <p className="mt-2 max-w-2xl text-xs leading-relaxed text-muted">
          Analyst view: {name} draws on {stackCount} stack entries and links to {resourceCount} outside source{resourceCount === 1 ? "" : "s"}
          {foundationClause}.
        </p>
        {level !== "ANALYST" && (
          <button
            type="button"
            onClick={() => setOverride("ANALYST")}
            className="mt-2 text-xs font-semibold text-accent underline-offset-2 hover:underline"
          >
            Show everything
          </button>
        )}
      </details>
    </div>
  );
}

export function ProjectDetail({ slug }: { slug: string }) {
  const navigate = useNavigate();
  const { goToSection } = useSectionNav();
  const project = projects.find((p) => p.slug === slug);
  // Prefer a curated, captioned set; fall back to the auto-generated gallery.
  const items: { src: string; caption: string }[] = project?.screens?.length
    ? project.screens.map((s) => ({ src: heavy(`/projects/${slug}/screenshots/${s.file}`), caption: s.caption }))
    : (galleries[slug] ?? []).map((src) => ({ src, caption: "" }));
  // CaseSpine's evidence shot is excluded from the marquee below so the same
  // frame isn't shown twice, seconds apart — the marquee stays a poster of
  // everything else.
  // Same base as `items` above, or the exact-string exclusion never matches and
  // the evidence frame shows twice (it compared a bare path against based ones).
  const outcomeShot = project?.detail?.outcomeScreenshot
    ? heavy(`/projects/${slug}/screenshots/${project.detail.outcomeScreenshot}`)
    : undefined;
  const marqueeSrcs = excludeOutcomeScreenshot(items.map((i) => i.src), outcomeShot);
  const previewIndex = Math.max(0, items.findIndex(item => item.src === outcomeShot));
  const preview = items[previewIndex];
  const [idx, setIdx] = useState<number | null>(null);
  const root = useScrollReveal(slug);
  const railRef = useRef<HTMLDivElement>(null);
  const lightboxCloseRef = useRef<HTMLButtonElement>(null);
  const lightboxTriggerRef = useRef<HTMLElement | null>(null);
  const scrollRail = (dir: number) =>
    railRef.current?.scrollBy({ left: dir * railRef.current.clientWidth * 0.85, behavior: prefersReducedMotion() ? "instant" : "smooth" });

  // idea-atlas.md#PATH-1/reality-spec.md §6: every project page you land on
  // registers in the session's own touched-path list — the earned-density
  // GUIDED signal and /map's lit nodes both read this, and it's never
  // persisted or sent (sessionRipple.ts's own contract).
  useEffect(() => {
    touch(slug);
  }, [slug]);

  // Swap the browser-tab favicon to this project's brand icon while its page is
  // open; restore the site default on unmount (e.g. navigating back to #work).
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link || !project?.icon) return;
    const original = link.href;
    link.href = project.icon;
    return () => {
      link.href = original;
    };
  }, [project]);

  // Tab title + description while this page is open used to be set here
  // imperatively (snapshot document.title on mount, restore it on unmount).
  // On a browser Back off this page, the destination route's OWN head()
  // (below, and every other route's) had already set the correct title before
  // this effect's cleanup fired — restoring a STALE snapshot taken back when
  // this page mounted, clobbering the destination's real title with this
  // page's. /project/$slug's `head()` already sets the same title and
  // description declaratively (see routes/project.$slug.tsx), the mechanism
  // every other route relies on with no per-component effect at all, so this
  // one is deleted rather than patched to fire correctly on every nav path.

  const close = useCallback(() => setIdx(null), []);
  const step = useCallback(
    (d: number) => setIdx((i) => (i === null ? i : (i + d + items.length) % items.length)),
    [items.length],
  );
  useEffect(() => {
    if (idx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [idx, close, step]);

  // Focus management for the lightbox overlay: it visually covers the whole
  // viewport but nothing traps Tab inside it, so a keyboard user needs a
  // clear entry point (the close button) and their focus handed back to
  // whatever they were on (the gallery thumbnail) once it closes — otherwise
  // Escape/click-away "closes" a dialog that's still holding their focus.
  const lightboxOpen = idx !== null;
  useEffect(() => {
    if (!lightboxOpen) return;
    lightboxTriggerRef.current = document.activeElement as HTMLElement | null;
    lightboxCloseRef.current?.focus();
    return () => {
      lightboxTriggerRef.current?.focus();
    };
  }, [lightboxOpen]);

  if (!project) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-24 text-center">
        <p className="text-zinc-400">Project not found.</p>
        <button type="button" onClick={() => goToSection("projects")} className="mt-4 inline-flex items-center gap-1 text-accent">
          <ArrowLeft size={16} /> Back to projects
        </button>
      </div>
    );
  }
  const d = project.detail;
  const resources = resourceRows().find(row => row.project.slug === slug)?.resources.filter(resource => resource.kind !== "case study" && resource.kind !== "showcase") ?? [];
  const foundations = sharedFoundation.libs.filter(lib => lib.usedBy.includes(project.name));
  const connected = projects.filter(other => other.slug !== slug && other.detail && foundations.some(lib => lib.usedBy.includes(other.name)));
  const chapters = [
    { id: `showcase-${slug}`, label: "Watch the story", visible: FILM_PROJECTS.has(slug) },
    { id: "project-surfaces", label: "Explore the app", visible: Boolean(project.targets?.length) },
    { id: "architecture", label: "Understand the system", visible: Boolean(d?.diagrams?.length) },
    { id: "screens", label: "Inspect the screens", visible: items.length > 0 },
    { id: "connections", label: "Follow the connections", visible: true },
  ].filter(chapter => chapter.visible);
  const t = project.theme;
  const themeVars: Record<string, string> = {};
  if (t) {
    themeVars["--color-accent"] = t.accent;
    themeVars["--color-accent-dim"] = t.accentDim;
    if (t.ink) themeVars["--color-ink"] = t.ink;
    if (t.surface) themeVars["--color-surface"] = t.surface;
    if (t.card) themeVars["--color-card"] = t.card;
    if (t.line) themeVars["--color-line"] = t.line;
    if (t.displayFont) themeVars["--font-display"] = t.displayFont;
  }
  const themeStyle = t ? (themeVars as unknown as CSSProperties) : undefined;

  return (
    <main ref={root} id="main-content" tabIndex={-1} className="project-detail min-h-screen bg-ink" style={themeStyle}>
      {/* Hero with animated aurora wash */}
      <div className="relative overflow-hidden border-b border-line">
        <div className="aurora pointer-events-none absolute inset-0 opacity-80 print:hidden" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent to-ink print:hidden" />
        <div className="section-y relative mx-auto max-w-5xl px-6">
          <button type="button" onClick={() => goToSection("projects")} className="inline-flex items-center gap-2 text-sm text-zinc-300 transition hover:text-accent">
            <ArrowLeft size={16} /> All projects
          </button>
          {/* Case-study triptych: the name and what it is, the brief, and what
              actually shipped — three columns you can read in any order. It
              replaced a single stacked run of paragraphs, which made every
              project read like the same block of text at a glance. */}
          <div className="project-studio-heading mt-8 grid items-center gap-10 lg:grid-cols-2 lg:gap-12">
            <div>
              <p className="rise-in text-xs font-semibold uppercase tracking-widest text-accent">// project</p>
              {/* Shared-element morph target: the home projects-grid card title of
                  the same `project-title-<slug>` name lifts into this hero heading
                  on card→detail navigation (View Transitions). rise-in stays for
                  direct loads, where no morph occurs. */}
              <h1
                className="rise-in rise-in-1 font-display mt-2 text-hero font-bold tracking-tight text-balance"
                style={{ viewTransitionName: `project-title-${slug}` }}
              >
                {project.name}
              </h1>
              <span className="sheen rise-in rise-in-1 mt-3 block h-[3px] w-28 rounded-full bg-clip-content" />
              <p className="rise-in rise-in-2 mt-4 text-lg text-accent">{project.tagline}</p>
            </div>
            {preview ? (
              <button type="button" className="project-studio-preview" onClick={() => setIdx(previewIndex)} aria-label={`Enlarge preview of ${project.name}`}>
                <span className="project-studio-orbit" aria-hidden="true" />
                <img src={preview.src} alt={preview.caption || `${project.name} application`} decoding="async" />
                <span className="project-studio-preview-label">Enlarge preview</span>
              </button>
            ) : d?.metrics && d.metrics.length > 0 ? (
              /* No captured screen for this project: show its measured numbers
                 instead of a decorative monogram. Static final values, so it
                 reads the same with JS off or motion reduced; the animated
                 band below repeats them as the count-up. */
              <dl className="project-studio-readout" aria-label={`${project.name}, measured`}>
                {d.metrics.slice(0, 3).map((m) => (
                  <div key={m.label} className="project-studio-readout-row">
                    <dt>{m.label}</dt>
                    <dd>{m.value}</dd>
                  </div>
                ))}
              </dl>
            ) : <div className="project-studio-monogram" aria-hidden="true">{project.name.slice(0, 2).toUpperCase()}</div>}
          </div>
          <div className="project-studio-brief mt-10 grid gap-8 lg:grid-cols-[1.3fr_1fr]">
            <div className="rise-in rise-in-2">
              <p className="brief-label">The brief</p>
              <p className="mt-3 leading-relaxed text-zinc-300">{d?.overview ?? project.description}</p>
            </div>
            {project.highlights.length > 0 && (
              <div className="rise-in rise-in-3">
                <p className="brief-label">What shipped</p>
                <ul className="mt-3 space-y-2.5 text-sm leading-snug text-zinc-300">
                  {project.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <div className="rise-in rise-in-3 mt-8 flex flex-wrap gap-2">
            {project.stack.map((s) => (
              <span key={s} className="rounded-full border border-accent/25 bg-accent/5 px-2.5 py-0.5 text-xs text-accent/90">
                {s}
              </span>
            ))}
          </div>
          <div className="rise-in rise-in-3 mt-6 flex flex-wrap items-center gap-4 print:hidden">
            {project.links.map((l) => {
              const ctaClass = "cta-glow inline-flex items-center gap-1.5 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-ink transition hover:bg-accent-dim";
              if (!l.url.startsWith("#")) {
                return (
                  <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className={ctaClass}>
                    {l.label} <ArrowUpRight size={14} />
                  </a>
                );
              }
              const c = classifyHash(l.url);
              if (c.kind === "section") {
                return (
                  <button key={l.url} type="button" onClick={() => goToSection(c.id)} className={ctaClass}>
                    {l.label} <ArrowUpRight size={14} />
                  </button>
                );
              }
              const to = c.kind === "project" ? "/project/$slug" : c.to;
              const params = c.kind === "project" ? { slug: c.slug } : undefined;
              return (
                <Link key={l.url} to={to} params={params} className={ctaClass}>
                  {l.label} <ArrowUpRight size={14} />
                </Link>
              );
            })}
            {project.deployments?.some((d) => d.url) && (
              <a
                href={project.deployments.find((d) => d.url)!.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-5 py-2 text-sm font-semibold text-accent transition hover:bg-accent/20"
              >
                Install it <ArrowUpRight size={14} />
              </a>
            )}
            {LAB_OF[slug] && (
              <button
                onClick={() => { openLab(LAB_OF[slug]); navigate({ to: "/lab" }); }}
                className="flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-[11px] font-bold text-accent transition hover:bg-accent/20"
              >
                Open in Lab Bench →
              </button>
            )}
            <button
              onClick={() => openChat(`Walk me through the ${project.name} build — the architecture and the hardest problems.`)}
              className={
                t
                  ? "inline-flex items-center gap-1.5 rounded-full border border-accent/40 px-4 py-2 text-sm font-semibold text-accent transition hover:border-accent hover:bg-accent/10"
                  : "inline-flex items-center gap-1.5 rounded-full border border-accent2/40 px-4 py-2 text-sm font-semibold text-accent2 transition hover:border-accent2 hover:bg-accent2/10"
              }
            >
              ✦ Ask about {project.name}
            </button>
            <ShareProject slug={slug} name={project.name} />
            <span className="text-sm text-muted">{project.status}</span>
          </div>
          <FieldNotes slug={slug} className="rise-in rise-in-3 mt-4" stagger />
          <LessonNotes slug={slug} className="rise-in rise-in-3 mt-2" stagger />
          <SystemStrip slug={slug} className="rise-in rise-in-3 mt-3" stagger />
          <div className="rise-in rise-in-3 mt-3">
            <CiStrip slug={slug} links={project.links} />
          </div>
        </div>
      </div>

      {/* The poster band: real screens, full-bleed, straight under the header.
          Without it the page opened on three columns of prose and nothing to
          look at until well past the fold. */}
      {items.length > 0 && (
        <ScreenMarquee screens={marqueeSrcs} alt={`Screens from ${project.name}`} />
      )}

      <nav className="project-chapters" aria-label="Explore this project">
        <div>{chapters.map((chapter, index) => <a key={chapter.id} href={`#${chapter.id}`}>
          <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>{chapter.label}
        </a>)}</div>
      </nav>

      {/* The 30-second version: problem, decision, result — before the full
          "How it works" grid further down. */}
      {d && (
        <CaseSpine
          d={d}
          slug={slug}
          accent={t?.accent}
          filmAnchor={FILM_PROJECTS.has(slug) ? `#showcase-${slug}` : undefined}
        />
      )}

      {/* Earned density: idea-atlas.md#PATH-2 */}
      <EarnedDepth
        slug={slug}
        name={project.name}
        stackCount={project.stack.length}
        resourceCount={resources.length}
        foundationCount={foundations.length}
        connectedCount={connected.length}
      />

      {/* Narrated product tour — storyboarded from real screens */}
      {FILM_PROJECTS.has(slug) && (
        <section id={`showcase-${slug}`} className="border-b border-line bg-surface">
          <div className="section-y mx-auto max-w-4xl px-6">
            <SectionHeader eyebrow="guided tour" title="The product, narrated" />
            <p className="reveal -mt-4 mb-8 max-w-2xl text-sm leading-relaxed text-zinc-400">
              A recorded walkthrough of the app with sample content. Tap the speaker for the voiceover, or read the captions. In-app figures describe the recorded demo, not live production activity.
            </p>
            <div className="reveal">
              <ShowcaseFilm slug={slug} title={project.name} />
            </div>
          </div>
        </section>
      )}

      {/* Where it actually ships. A repo proves it was written; a listing proves it ships. */}
      {project.deployments && project.deployments.length > 0 && (
        <section className="border-b border-line bg-surface">
          <div className="section-y mx-auto max-w-4xl px-6">
            <SectionHeader eyebrow="shipping" title="Where you can actually get it" />
            <p className="reveal -mt-4 mb-8 max-w-2xl text-sm leading-relaxed text-zinc-400">
              Every line below is checkable. Add the repository in an F-Droid client and the app installs,
              signed with the same key its listing pins.
            </p>
            <ul className="reveal flex flex-col gap-3">
              {project.deployments.map((dep) => (
                <li key={dep.channel} className="panel flex flex-col gap-1 p-5 sm:flex-row sm:items-start sm:gap-5">
                  <span className="font-display shrink-0 text-sm font-bold text-accent sm:w-40">{dep.channel}</span>
                  <span className="flex-1 text-sm leading-relaxed text-zinc-400">
                    {dep.detail}
                    {dep.url && (
                      <>
                        {" "}
                        <a
                          href={dep.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-accent underline-offset-2 hover:underline"
                        >
                          open <ArrowUpRight size={11} />
                        </a>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <div className="reveal mt-10">
              <SectionHeader eyebrow="pipeline" title="The build that put it there" />
              <p className="-mt-4 mb-6 max-w-2xl text-sm leading-relaxed text-zinc-400">
                Read live from GitHub Actions and the F-Droid index. Not a badge: the actual runs,
                what shipped, and the certificate you can check the download against.
              </p>
              <PipelineShowcase slug={slug} />
            </div>
          </div>
        </section>
      )}

      {/* Metrics band — same animated count-up/gauge as the homepage */}
      {d?.metrics && d.metrics.length > 0 && (
        <section className="border-b border-line bg-surface">
          {PROJECT_STATS_METRICS.has(slug) && (
            <div className="mx-auto flex max-w-5xl justify-end px-6 pt-4" onClick={markEvidenceOpened}>
              <EvidenceChip
                file="projectStats.ts"
                stamp={projectStatsGeneratedAt}
                source="repo settings.gradle.kts + README"
              />
            </div>
          )}
          <div className="mx-auto grid max-w-5xl grid-cols-1 divide-y divide-line px-6 py-4 sm:grid-cols-2 sm:divide-y-0 sm:divide-x sm:py-8 lg:grid-cols-4">
            {d.metrics.map((m) => (
              <AnimatedMetric key={m.label} metric={m} />
            ))}
          </div>
        </section>
      )}

      {/* Multiplatform device-wall — "one codebase, N surfaces", the thesis */}
      {project.targets && project.targets.length > 0 && (
        <section id="project-surfaces" className="section-y border-b border-line">
          <div className="mx-auto max-w-4xl px-6">
            <SectionHeader eyebrow="multiplatform" title="One codebase, every surface" />
            <p className="reveal -mt-4 mb-2 max-w-2xl text-sm leading-relaxed text-zinc-400">
              Recorded app screens and, where available, the running build. Sample content inside a screen is separate from the source-linked project metrics.
            </p>
            {/* Read from the running build's own manifest, not typed here — see
                src/lib/appManifest.ts. Shown once at the project level because
                DeviceWall's own copy only renders while the "browser" tab is
                the one active. */}
            <div className="reveal mb-8">
              <AppManifestBadge liveUrl={project.targets.find((t2) => t2.liveUrl)?.liveUrl} />
            </div>
            <div className="reveal">
              <DeviceWall key={slug} targets={project.targets} slug={slug} accent={t?.accent} />
            </div>
          </div>
        </section>
      )}

      {/* Videos — device-framed, autoplay on view */}
      {d?.videos && d.videos.length > 0 && (
        <section className="border-b border-line bg-surface">
          <div className="section-y mx-auto max-w-5xl px-6">
            <SectionHeader eyebrow="in motion" title="Watch it run" />
            <div className="reveal grid gap-8 sm:grid-cols-3">
              {d.videos.map((v) => (
                <AutoVideo key={v.src} src={v.src} caption={v.caption} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Deep-dive sections — tilt-glow cards, same signature hover as the homepage */}
      {d?.sections && d.sections.length > 0 && (
        <section className="section-y mx-auto max-w-5xl px-6">
          <SectionHeader eyebrow="design notes" title="How it works" />
          {/* Progressive disclosure: an indexed list of native <details> rows, the
              first one open. It reads as a table of contents instead of eight
              identical cards, and the page is shorter until a row is wanted.
              Native <details> keeps keyboard and screen-reader behaviour free. */}
          <div className="design-notes reveal">
            {d.sections.map((s, i) => (
              <details key={s.heading} name={`notes-${slug}`} open={i === 0} className="design-note">
                <summary>
                  <span className="design-note-index" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                  <span className="design-note-title">{s.heading}</span>
                </summary>
                <p className="design-note-body">{s.body}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      {/* Roster (e.g. Gaddi's six roles) */}
      {d?.roles && d.roles.length > 0 && (
        <section className="border-t border-line bg-surface">
          <div className="section-y mx-auto max-w-5xl px-6">
            <SectionHeader eyebrow="cast" title="The roster" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {d.roles.map((r, i) => (
                <div key={r.name} className="reveal h-full" style={{ transitionDelay: `${(i % 3) * 80}ms` }}>
                  <TiltCard maxTilt={3}>
                    <div className="panel card-elevated flex h-full gap-3 p-4">
                      <span
                        className="mt-1 h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-black/40"
                        style={{ backgroundColor: r.color }}
                      />
                      <div>
                        <h3 className="font-display text-base font-bold">{r.name}</h3>
                        <p className="mt-0.5 text-sm leading-snug text-zinc-400">{r.power}</p>
                      </div>
                    </div>
                  </TiltCard>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Architecture diagrams (Mermaid) */}
      {d?.diagrams && d.diagrams.length > 0 && (
        <section id="architecture" className="border-t border-line">
          <div className="section-y mx-auto max-w-5xl px-6">
            <SectionHeader eyebrow="architecture" title="How it's built" />
            {/* items-start: CSS Grid's default align-items is stretch, so a
                short diagram's card used to inflate to match a tall sibling's
                height in the same row (kmp-family's "Three repos, one seam
                each" next to its several-thousand-pixel module-adoption
                graph) — a large empty bordered void rather than a short card
                beside a long one. Sizing each card to its own content is the
                right default for every project's diagram pair, not only
                kmp-family's mismatched one. */}
            <div className="grid items-start gap-6 lg:grid-cols-2">
              {d.diagrams.map((dg, i) => (
                <DiagramCard key={dg.title} diagram={dg} id={`mmd-${slug}-${i}`} accent={t?.accent} card={t?.card} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Tech stack */}
      {d?.techStack && d.techStack.length > 0 && (
        <section className="border-t border-line bg-surface">
          <div className="section-y mx-auto max-w-5xl px-6">
            <SectionHeader eyebrow="under the hood" title="Tech stack" />
            <dl className="tech-rows reveal">
              {d.techStack.map((ts) => (
                <div key={ts.group} className="tech-row">
                  <dt>{ts.group}</dt>
                  <dd>
                    {ts.items.map((it) => (
                      <span key={it}>{it}</span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}

      {/* kmp-family: the measured module-adoption matrix, idea-atlas.md#I4 */}
      {slug === "kmp-family" && (
        <section className="border-t border-line bg-surface">
          <div className="section-y mx-auto max-w-5xl px-6">
            <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
              <SectionHeader eyebrow="adoption" title="Which app substituted which module" />
              <div onClick={markEvidenceOpened}>
                <EvidenceChip file="projectStats.ts" stamp={projectStatsGeneratedAt} source="repo settings.gradle.kts + README" />
              </div>
            </div>
            <div className="reveal panel card-elevated p-4">
              <KmpAdoption />
            </div>
            <div className="reveal panel card-elevated mt-8 p-5">
              <h3 className="mb-4 text-sm font-semibold text-zinc-200">Every catalog module, and the apps that use it</h3>
              <ForceGraph
                data={KMP_FORCE_GRAPH}
                title="kmp-toolkit module graph"
                summary={`${kmpGraph.modules.length} modules of kmp-toolkit, the two shared libraries, and the ${kmpGraph.consumers.length} apps that substitute them. Drag to orbit.`}
              />
            </div>
          </div>
        </section>
      )}

      {/* paymentslab-kmp: compare two cataloged gateways, and the rails they route to */}
      {slug === "paymentslab-kmp" && (
        <section className="border-t border-line bg-surface">
          <div className="section-y mx-auto max-w-5xl px-6">
            <SectionHeader eyebrow="gateways" title="Compare two providers" />
            <div className="reveal">
              <GatewayCompare />
            </div>
            <div className="reveal panel card-elevated mt-8 p-5">
              <h3 className="mb-4 text-sm font-semibold text-zinc-200">One contract, five money-movement rails</h3>
              <Mermaid code={RAILS_MERMAID} id={`mmd-${slug}-rails`} accent={t?.accent} card={t?.card} />
            </div>
          </div>
        </section>
      )}

      {/* doori: the Room schema version the app is actually on right now */}
      {slug === "doori" && (
        <section className="border-t border-line bg-surface">
          <div className="section-y mx-auto max-w-5xl px-6">
            <div className="reveal panel card-elevated flex flex-wrap items-center justify-between gap-4 p-6">
              <div>
                <p className="brief-label">Local database</p>
                <p className="font-display mt-2 text-3xl font-bold text-accent">
                  {projectStats.doori.schemaVersion} <span className="text-sm font-normal text-muted">schema version</span>
                </p>
              </div>
              <div onClick={markEvidenceOpened}>
                <EvidenceChip file="projectStats.ts" stamp={projectStatsGeneratedAt} source="repo settings.gradle.kts + README" />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Design directions — renders only for projects that have a compare set */}
      <CompareSection slug={slug} />

      {/* Gallery — horizontal carousel (space-saving), hover glow, navigable lightbox */}
      {items.length > 0 && (
        <section id="screens" className="border-t border-line">
          <div className="section-y mx-auto max-w-6xl px-6">
            <div className="mb-8 flex items-center justify-between gap-4">
              <div>
                <p className="section-eyebrow mb-2">// gallery</p>
                <h2 className="font-display text-h2 font-bold tracking-tight">
                  Screens <span className="text-muted">({items.length})</span>
                </h2>
              </div>
              <div className="flex gap-2 print:hidden">
                <button
                  onClick={() => scrollRail(-1)}
                  aria-label="Scroll left"
                  className="rounded-full border border-line bg-card p-2 text-zinc-300 transition hover:border-accent/50 hover:text-accent"
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  onClick={() => scrollRail(1)}
                  aria-label="Scroll right"
                  className="rounded-full border border-line bg-card p-2 text-zinc-300 transition hover:border-accent/50 hover:text-accent"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
            <div ref={railRef} className="hide-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3">
              {items.map((it, i) => (
                <button
                  key={it.src}
                  onClick={() => setIdx(i)}
                  className="group/shot shrink-0 snap-start"
                  title={it.caption}
                >
                  {/* Fixed height, natural width, capped. This used to force aspect-[9/19] + object-cover on
                      every capture, which is a phone frame — so Gaddi, whose captures are 46 desktop
                      1440x900 frames against 10 phone ones, had its landscape screenshots cropped to
                      a vertical sliver. Doori is almost all 411x891, so the bug was invisible there
                      and shipped. A rail of equal-height, varying-width tiles keeps every project's
                      real shape and still lines up. The width cap matters as much: PaymentsLab-KMP
                      ships component strips as wide as 6.67:1, which at this height would render
                      1,920px across and swallow the whole rail. */}
                  <span className="panel gallery-item flex h-72 max-w-[26rem] items-center justify-center overflow-hidden">
                    {/* alt="" when the caption is already on screen. The
                        caption sits directly below this image AND is the
                        button's `title`, so alt={it.caption} made a screen
                        reader say the same sentence twice inside one control —
                        Lighthouse flags all 64 of them as redundant alt text.
                        A decorative alt is correct here: the image is not
                        conveying anything the caption does not. When there is
                        no caption the alt has to do the work instead. */}
                    <Picture
                      src={it.src}
                      alt={it.caption ? "" : "Screenshot"}
                      className="max-h-full max-w-full object-contain"
                    />
                  </span>
                  {it.caption && (
                    <span className="mt-2 line-clamp-2 block max-w-64 text-center text-xs text-muted transition group-hover/shot:text-accent">
                      {it.caption}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <p className="mt-3 text-center text-xs text-muted sm:text-left">Swipe or use the arrows · tap a screen to enlarge</p>
          </div>
        </section>
      )}

      {/* Explore more */}
      {d?.extraLinks && d.extraLinks.length > 0 && (
        <section className="border-t border-line bg-surface">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-3 px-6 py-8">
            <span className="text-xs font-semibold uppercase tracking-widest text-accent">Explore more</span>
            {d.extraLinks.map((l) => (
              <a
                key={l.url}
                href={l.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-sm font-semibold text-zinc-300 transition hover:text-accent"
              >
                {l.label} <ArrowUpRight size={14} />
              </a>
            ))}
            <Link to="/resume" className="inline-flex items-center gap-1 text-sm font-semibold text-zinc-300 transition hover:text-accent">
              Résumé
            </Link>
          </div>
        </section>
      )}

      <section id="connections" className="project-connections border-t border-line">
        <div className="section-y mx-auto max-w-5xl px-6">
          <p className="kicker-accent">Follow the connections</p>
          <h2 className="font-display mt-2 text-h2 font-bold">From this build, go deeper.</h2>
          <div className="mt-6 flex flex-wrap gap-3">
            {resources.map(resource => <a key={resource.url} href={resource.url} target={resource.url.startsWith("https://") ? "_blank" : undefined} rel={resource.url.startsWith("https://") ? "noreferrer" : undefined} className="project-resource-link">
              <span className="block text-xs text-muted">{resource.kind}</span><span>{resource.label} ↗</span>
            </a>)}
            <Link to="/map" className="project-resource-link"><span className="block text-xs text-muted">Spatial overview</span><span>Explore the connected map ↗</span></Link>
          </div>
          {foundations.length > 0 && <div className="mt-8 border-t border-line pt-6">
            <h3 className="font-display text-lg font-semibold">Shared foundations</h3>
            <p className="mt-2 text-sm text-zinc-400">This project uses {foundations.map(lib => lib.name).join(" and ")}. Follow the same foundations into another build.</p>
            <div className="mt-4 flex flex-wrap gap-3">{connected.map(other => <Link key={other.slug} to="/project/$slug" params={{ slug: other.slug }} className="project-resource-link"><span className="block text-xs text-muted">Shared Kotlin foundation</span><span>{other.name} →</span></Link>)}
              <Link to="/project/$slug" params={{ slug: "kmp-family" }} className="project-resource-link"><span className="block text-xs text-muted">Platform libraries</span><span>Explore the foundation →</span></Link>
            </div>
          </div>}
        </div>
      </section>

      {/* Keep the journey moving: next build in the loop + ways back. */}
      <NextProject slug={slug} />
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-6 px-6 py-12 text-center print:hidden">
        <button type="button" onClick={() => goToSection("projects")} className="inline-flex items-center gap-2 text-sm text-accent transition hover:text-accent-dim">
          <ArrowLeft size={16} /> Back to all projects
        </button>
        <Link to="/map" className={`inline-flex items-center gap-1 text-sm text-zinc-400 transition ${t ? "hover:text-accent" : "hover:text-accent2"}`}>
          See how everything connects →
        </Link>
      </div>

      {/* Lightbox */}
      {idx !== null && (
        <div
          className="fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={close}
          role="dialog"
          aria-modal="true"
          aria-label={`Screenshot ${idx + 1} of ${items.length}${items[idx].caption ? `: ${items[idx].caption}` : ""}`}
        >
          <button
            ref={lightboxCloseRef}
            onClick={close}
            aria-label="Close screenshot viewer"
            className="absolute right-5 top-5 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
          >
            <X size={20} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); step(-1); }}
            aria-label="Previous screenshot"
            className="absolute left-3 rounded-full bg-white/10 p-2.5 text-white hover:bg-white/20 sm:left-8"
          >
            <ChevronLeft size={22} />
          </button>
          <Picture
            key={items[idx].src}
            src={items[idx].src}
            alt={items[idx].caption}
            loading="eager"
            className="lb-in max-h-[85vh] max-w-full rounded-xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            onClick={(e) => { e.stopPropagation(); step(1); }}
            aria-label="Next screenshot"
            className="absolute right-3 rounded-full bg-white/10 p-2.5 text-white hover:bg-white/20 sm:right-8"
          >
            <ChevronRight size={22} />
          </button>
          <span className="absolute bottom-5 flex flex-col items-center gap-1 text-xs text-zinc-400">
            {items[idx].caption && <span className="text-zinc-200">{items[idx].caption}</span>}
            <span>{idx + 1} / {items.length}</span>
          </span>
        </div>
      )}
    </main>
  );
}
