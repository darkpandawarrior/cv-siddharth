import { useEffect, useRef, useState } from "react";
import { Smartphone, Watch, Monitor, Globe, ChevronLeft, ChevronRight, Play } from "lucide-react";
import type { ProjectTarget } from "./data/profile.ts";
import { useLivePaint } from "./lib/livePaint.ts";
import { rasterSources } from "./lib/rasterSources.ts";
import { heavy } from "./lib/assetBase.ts";
import { useAppManifest } from "./lib/appManifest.ts";

/** Same three-state palette /ops already uses for OK/DEGRADED/BROKEN
 *  (src/OpsBoard.tsx's STATE_COLOR) — not re-exported from there since it's
 *  a private const, but the mapping itself is the house convention, not an
 *  invention of this component. */
const APP_STATE_COLOR = { OK: "var(--color-signal)", DEGRADED: "var(--color-accent)", BROKEN: "var(--color-danger)" } as const;

/** "Which commit is actually running", read from the build's own manifest at
 *  runtime — never baked in at this repo's build time, so it's never a
 *  hand-written string that can go stale silently. Renders nothing while
 *  loading (the caption above already says something), a quiet unreachable
 *  note on a failed fetch, and a DEGRADED/BROKEN chip once the build has
 *  aged past freshnessSla.ts's APP_MANIFEST_SLA_DAYS. */
export function AppManifestBadge({ liveUrl }: { liveUrl?: string }) {
  const { manifest, age, state, error } = useAppManifest(liveUrl);
  if (!liveUrl) return null;
  if (error) return <p className="font-mono text-[10px] text-muted">build info unavailable</p>;
  if (!manifest || !state) return null;
  return (
    <p
      className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px] text-muted"
      title={`${manifest.repo} · ${manifest.engine} · ${(manifest.bytes / 1e6).toFixed(1)} MB`}
    >
      <span>
        {manifest.commit.slice(0, 7)} · built {manifest.builtAt}
      </span>
      {state !== "OK" && (
        <span
          className="rounded-full border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider"
          style={{ color: APP_STATE_COLOR[state], borderColor: APP_STATE_COLOR[state] }}
        >
          {state} · {age}d
        </span>
      )}
    </p>
  );
}

const PLATFORM_ICON: Record<ProjectTarget["platform"], React.ComponentType<{ size?: number }>> = {
  Android: Smartphone,
  iOS: Smartphone,
  "Wear OS": Watch,
  watchOS: Watch,
  Desktop: Monitor,
  Web: Globe,
};

/** Fires `inView` once, on first intersection — gates lazy iframe mounts. */
function useInView<T extends HTMLElement>(threshold = 0.15) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setInView(true), io.disconnect()), { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [inView, threshold]);
  return [ref, inView] as const;
}

/** The live web build. A screenshot floor sits underneath at all times, so the
 *  frame is never a dead box; the live iframe (lazy-mounted on first scroll into
 *  view) reveals over it *only* once the Wasm build genuinely starts painting.
 *
 *  Keying "ready" off the iframe's HTML `onLoad` was the bug — that fires the
 *  instant the ~2 KB index.html loads, long before the ~14 MB Wasm downloads,
 *  compiles and paints (and it fires even when the canvas never paints at all),
 *  leaving a dark box with no way to fall back. Instead we poll the child
 *  document for a real first frame when it's same-origin (local dev); the
 *  builds now live on GitHub Pages (see src/lib/assetBase.ts), so in
 *  production this falls back to lib/livePaint.ts's cross-origin timer.
 *
 *  Two shapes of build ship here, and the probe has to cover both. Gaddi, Doori
 *  and PaymentsLab-KMP render through a Skiko <canvas>, which only grows past its
 *  default 300×150 once it is genuinely rendering. The portfolio's CMP twin
 *  (Compose Multiplatform 1.12) ships NO canvas at all — it renders into a plain
 *  #compose div and its main() hides the #boot overlay on the first frame. The
 *  probe used to look up `#ComposeTarget` by id, which that build does not have,
 *  so it polled for 18s, gave up, and — with no fallback screenshot configured —
 *  the "live" embed on /project/portfolio was a permanently black box. */
/** The screenshot floor under the live iframe. It was a bare <img> of the raw PNG, which React's
 *  server renderer also hoisted into a <link rel="preload">: /project/stutter downloaded a
 *  2.17 MB web_home.png (47 kB as AVIF) and failed the 3.5 MB total-byte-weight gate on its own.
 *  Same AVIF/WebP negotiation as FitImage; lazy, so no preload hint and no fetch until near view. */
function LiveFloor({ src }: { src: string }) {
  const sources = rasterSources(src);
  const img = <img src={src} alt="Live build preview" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />;
  if (!sources) return img;
  return (
    <picture style={{ display: "contents" }}>
      <source srcSet={sources.avif} type="image/avif" />
      {sources.webp && <source srcSet={sources.webp} type="image/webp" />}
      {img}
    </picture>
  );
}

function LiveEmbed({ url, fallback }: { url: string; fallback?: string }) {
  const [ref, inView] = useInView<HTMLDivElement>();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  // The detector moved to lib/livePaint.ts so DeviceMorph can share it rather
  // than keep a second copy of the canvas-vs-#boot logic. Same behaviour:
  // starts when the frame scrolls into view, gives up after 18s and keeps the
  // screenshot floor.
  const { painted, gaveUp } = useLivePaint(iframeRef, inView, undefined, url);

  return (
    <div ref={ref} className="relative aspect-video w-full overflow-hidden bg-black">
      {fallback && <LiveFloor src={fallback} />}
      {inView && (
        <iframe
          ref={iframeRef}
          src={url}
          title="Live web build"
          loading="lazy"
          // `pointer-lock` is not optional for the 3D builds. Pointer
          // Lock is DENIED outright inside an iframe unless the embedder
          // allows it, so without this a visitor can walk around
          // STUTTER but can never look around — the mouse simply never
          // gets captured, with no error anywhere.
          allow="fullscreen; pointer-lock"
          className={`absolute inset-0 h-full w-full border-0 transition-opacity duration-700 ${painted ? "opacity-100" : "opacity-0"}`}
        />
      )}
      {inView && !painted && !gaveUp && (
        <div className="font-mono-os absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-gradient-to-t from-black/85 to-transparent px-3 pb-3 pt-10 text-xs text-accent/80">
          <span className="boot-caret">▍</span> booting live build — first load pulls the ~14&nbsp;MB Wasm…
        </div>
      )}
    </div>
  );
}

/** Renders `src` filling the frame edge-to-edge (`object-cover`) when its
 *  real aspect ratio is close to the frame's `targetAspect`, and falls back
 *  to a letterboxed `object-contain` on a black backdrop when it isn't —
 *  so a wrong-shaped capture (e.g. a landscape desktop grab) is never
 *  silently cropped into a misleading sliver inside a mismatched frame. */
export function FitImage({
  src,
  alt,
  targetAspect,
  className = "",
  loading,
  decoding,
}: {
  src: string;
  alt: string;
  targetAspect: number;
  className?: string;
  loading?: "lazy" | "eager";
  decoding?: "async" | "sync" | "auto";
}) {
  const [contain, setContain] = useState(false);
  const ref = useRef<HTMLImageElement>(null);

  // >20% aspect delta means this capture doesn't match the frame's shape — letterbox rather than
  // crop it.
  const measure = (img: HTMLImageElement | null) => {
    if (!img || !img.naturalWidth) return;
    const aspect = img.naturalWidth / img.naturalHeight;
    setContain(Math.abs(aspect - targetAspect) / targetAspect > 0.2);
  };

  // onLoad alone was not enough and the failure was invisible: this page is server-rendered, so an
  // image already in cache is `complete` before React attaches the handler, onLoad never fires, and
  // the state stays at its object-cover default. PaymentsLab-KMP's 320x470 screens are 43.7% off the
  // phone frame — comfortably past the threshold — and were still being cropped on the live site,
  // cutting "PaymentsLab-KMP" down to "entsLab-KMP". Measure on mount too.
  // targetAspect is in the deps because DeviceMorph changes the frame's shape
  // under a poster whose src never changes — without it the crop/letterbox
  // decision would be frozen at whichever form factor happened to render first.
  useEffect(() => measure(ref.current), [src, targetAspect]);

  // <picture>, so these go through the same AVIF/WebP pipeline every other
  // image on the site uses. They did not: FitImage cannot call Picture (it
  // needs the ref and onLoad to measure the decoded image), so it had quietly
  // been serving raw PNGs — including DeviceMorph's homepage poster, 104 kB
  // where its AVIF sibling is 13 kB. `display: contents` keeps the wrapper out
  // of layout entirely, so the <img>'s own positioning classes behave exactly
  // as they did when it had no parent.
  const sources = rasterSources(src);
  const img = (
    <img
      ref={ref}
      src={src}
      alt={alt}
      loading={loading}
      decoding={decoding}
      onLoad={(e) => measure(e.currentTarget)}
      className={`${className} ${contain ? "bg-black object-contain" : "object-cover object-top"}`}
    />
  );
  if (!sources) return img;
  return (
    <picture style={{ display: "contents" }}>
      <source srcSet={sources.avif} type="image/avif" />
      {sources.webp && <source srcSet={sources.webp} type="image/webp" />}
      {img}
    </picture>
  );
}

/** Device chrome around the active target's screens — phone bezel, round
 *  watch face, desktop title bar, or full browser chrome (with the live
 *  embed inside, for Web targets that have shipped a build). `shot` (the
 *  screen index) is owned by the parent so the shared prev/next arrows and
 *  dot-pagination can drive every frame type identically. */
function DeviceFrame({ target, slug, shot }: { target: ProjectTarget; slug: string; shot: number }) {
  const src = (file: string) => heavy(`/projects/${slug}/screenshots/${file}`);
  const shots = target.screens;
  // Previous/next changes which shot is showing, but every frame's alt text
  // read identically regardless of `shot` — a screen-reader user heard the
  // same string on every press. Screens carry no per-shot caption, so the
  // index is the cheapest true fact to add; silent when there's only one.
  const shotLabel = shots.length > 1 ? ` (${shot + 1} of ${shots.length})` : "";

  if (target.deviceFrame === "browser") {
    return (
      <div className="mx-auto w-full max-w-2xl overflow-hidden rounded-xl border border-line bg-[#0c100e] shadow-[0_22px_60px_-22px_rgba(0,0,0,0.85)]">
        <div className="flex items-center gap-2 border-b border-line/80 bg-card px-3 py-2">
          <span className="h-2.5 w-2.5 rounded-full bg-red-400/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-yellow-400/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-green-400/70" />
          <span className="ml-2 flex-1 truncate rounded-full bg-surface px-3 py-1 text-center font-mono text-[10px] text-muted">
            {target.liveUrl ?? `${slug}.web (not deployed)`}
          </span>
          {target.liveUrl && (
            <span className="live-badge flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold text-ink">
              <Play size={9} fill="currentColor" /> Live
            </span>
          )}
        </div>
        {target.liveUrl && (
          <div className="border-b border-line/60 bg-card/60 px-3 py-1.5">
            <AppManifestBadge liveUrl={target.liveUrl} />
          </div>
        )}
        {target.liveUrl ? (
          <LiveEmbed url={target.liveUrl} fallback={shots[0] ? src(shots[0]) : undefined} />
        ) : shots.length > 0 ? (
          <FitImage src={src(shots[shot])} alt={`${target.platform} — web${shotLabel}`} targetAspect={16 / 9} className="aspect-video w-full" />
        ) : (
          <div className="font-mono-os flex aspect-video w-full flex-col items-center justify-center gap-2 bg-black/40 text-xs text-muted">
            <Globe size={20} className="text-muted" />
            web target coming
          </div>
        )}
      </div>
    );
  }

  if (target.deviceFrame === "desktop") {
    // Also doubles as an honest stand-in for phone platforms that don't yet
    // have a real portrait capture (see Gaddi's Android/iOS targets) — a
    // landscape capture shown at its real shape, never stuffed into a phone
    // bezel it doesn't match.
    const isNativeDesktop = target.platform === "Desktop";
    return (
      <div className="mx-auto w-full max-w-2xl overflow-hidden rounded-xl border border-line bg-[#0c100e] shadow-[0_22px_60px_-22px_rgba(0,0,0,0.85)]">
        <div className="flex items-center gap-2 border-b border-line/80 bg-card px-3 py-2">
          <span className="h-2.5 w-2.5 rounded-full bg-red-400/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-yellow-400/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-green-400/70" />
          <span className="ml-2 text-[10px] text-muted">{isNativeDesktop ? `${target.platform} window` : `${target.platform} preview (desktop capture)`}</span>
        </div>
        {shots.length > 0 && (
          <FitImage src={src(shots[shot])} alt={`${target.platform} window${shotLabel}`} targetAspect={16 / 9} className="aspect-video w-full" />
        )}
      </div>
    );
  }

  if (target.deviceFrame === "widget") {
    // For widget / Live Activity captures — genuinely wide-short surfaces,
    // not full device screens. No bezel: a plain card, letterboxed so the
    // real widget shape is never cropped down to a sliver.
    return (
      <div className="mx-auto w-full max-w-md overflow-hidden rounded-2xl border border-line bg-[#0c100e] p-3 shadow-[0_22px_60px_-22px_rgba(0,0,0,0.85)]">
        {shots.length > 0 && (
          <FitImage src={src(shots[shot])} alt={`${target.platform} widget${shotLabel}`} targetAspect={16 / 9} className="aspect-video w-full rounded-lg" />
        )}
      </div>
    );
  }

  if (target.deviceFrame === "watch") {
    // watchOS (Apple Watch) is a rounded rectangle, not a circle — Wear OS
    // faces are genuinely round. Forcing an Apple Watch capture into a
    // circular mask both misrepresents the device and crops the corners.
    const isAppleWatch = target.platform === "watchOS";
    return (
      <div className={`device glow-pulse mx-auto w-40 sm:w-48 ${isAppleWatch ? "aspect-[4/5] !rounded-[2.5rem]" : "aspect-square !rounded-full"}`}>
        {shots.length > 0 && (
          <FitImage
            src={src(shots[shot])}
            alt={`${target.platform} watch face${shotLabel}`}
            targetAspect={isAppleWatch ? 4 / 5 : 1}
            className="h-full w-full"
          />
        )}
      </div>
    );
  }

  // phone (default)
  return (
    <div className="device glow-pulse mx-auto aspect-[9/19] w-40 sm:w-48">
      {shots.length > 0 && (
        <FitImage src={src(shots[shot])} alt={`${target.platform} screen${shotLabel}`} targetAspect={9 / 19} className="h-full w-full" />
      )}
    </div>
  );
}

/**
 * "One codebase, N surfaces" — a target switcher that shows a project's real
 * screenshots (or, for Web, the deployed build live) in the right device
 * chrome per platform. The tab row scrolls horizontally on narrow screens so
 * it never overflows; arrows step through a target's screens.
 */
export function DeviceWall({ targets, slug, accent }: { targets: ProjectTarget[]; slug: string; accent?: string }) {
  const [active, setActive] = useState(0);
  const [shot, setShot] = useState(0);
  const target = targets[active];
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function pick(i: number) {
    setActive(i);
    setShot(0);
  }

  // Roving focus: arrow keys move both the active target and DOM focus
  // together, so repeated presses step through every tab (not just toggle
  // between the pressed button and its neighbour).
  function onTabKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = e.key === "ArrowRight" ? (active + 1) % targets.length : (active - 1 + targets.length) % targets.length;
    pick(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label="Platform"
        className="hide-scrollbar rail-fade-x mb-6 flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1"
      >
        {targets.map((t, i) => {
          const TIcon = PLATFORM_ICON[t.platform];
          return (
            <button
              key={t.platform}
              ref={(el) => { tabRefs.current[i] = el; }}
              role="tab"
              aria-selected={i === active}
              onClick={() => pick(i)}
              onKeyDown={onTabKeyDown}
              className={`flex shrink-0 snap-start items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold transition ${
                i === active
                  ? "border-accent bg-accent/15 text-accent"
                  : "border-line text-zinc-400 hover:border-accent/40 hover:text-zinc-200"
              }`}
            >
              <TIcon size={14} /> {t.platform}
              {t.liveUrl && <Play size={9} fill="currentColor" className="text-accent" />}
            </button>
          );
        })}
      </div>

      <div key={target.platform} className="fade-in">
        <div className="relative flex items-center justify-center gap-3">
          {target.screens.length > 1 && target.deviceFrame !== "browser" && (
            <button
              onClick={() => setShot((s) => (s - 1 + target.screens.length) % target.screens.length)}
              aria-label="Previous screen"
              className="hidden shrink-0 rounded-full border border-line bg-card p-2 text-zinc-300 transition hover:border-accent/50 hover:text-accent sm:flex"
            >
              <ChevronLeft size={16} />
            </button>
          )}
          {/* min-w-0: a flex item won't shrink past its content's natural
              width by default, so the browser-chrome URL bar's own `truncate`
              (DeviceFrame below) never got the chance to apply — the frame,
              and the page under it, stayed as wide as the longest untruncated
              live-demo URL wanted (465px/459px scrollWidth on a 390px phone
              for portfolio/stutter's longer URLs; gaddi's shorter one never
              hit the natural-width floor this fixes). */}
          <div className="min-w-0 flex-1">
            <DeviceFrame target={target} slug={slug} shot={shot} />
          </div>
          {target.screens.length > 1 && target.deviceFrame !== "browser" && (
            <button
              onClick={() => setShot((s) => (s + 1) % target.screens.length)}
              aria-label="Next screen"
              className="hidden shrink-0 rounded-full border border-line bg-card p-2 text-zinc-300 transition hover:border-accent/50 hover:text-accent sm:flex"
            >
              <ChevronRight size={16} />
            </button>
          )}
        </div>
        {target.screens.length > 1 && target.deviceFrame !== "browser" && (
          <div className="mt-4 flex flex-wrap items-center justify-center sm:hidden">
            {target.screens.map((_, i) => (
              <button
                key={i}
                aria-label={`Screen ${i + 1}`}
                onClick={() => setShot(i)}
                aria-pressed={i === shot}
                className="flex h-8 w-8 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span aria-hidden className="h-1.5 rounded-full transition-all"
                  style={{ width: i === shot ? 18 : 6, backgroundColor: i === shot ? (accent ?? "var(--color-accent)") : "var(--color-line)" }} />
              </button>
            ))}
          </div>
        )}
        {target.note && <p className="mt-4 max-w-md text-center text-xs leading-relaxed text-muted mx-auto">{target.note}</p>}
      </div>
    </div>
  );
}
