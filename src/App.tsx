import { Disclose } from "./Disclose.tsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { Hydrate } from "@tanstack/react-start";
import { visible } from "@tanstack/react-start/hydration";
import {
  MapPin,
  ArrowUpRight,
  MessageCircle,
  Smartphone,
  Watch,
  Monitor,
  Globe,
  Play,
  Target,
  Crown,
} from "lucide-react";
import {profile, metrics, experience, education, caseStudies, skills, projects, cardMedia, siteRooms } from "./data/profile.ts";
import { countWord } from "./data/labs.ts";
import { projectStats, projectStatsGeneratedAt } from "./data/projectStats.ts";
import { EvidenceChip } from "./EvidenceChip.tsx";
import { ReposShowcase } from "./ReposShowcase.tsx";
import { openChat } from "./lib/chatBus.ts";
import { useInertBackdrop } from "./lib/inertBackdrop.ts";
import { wrapFocusTarget } from "./lib/focusTrap.ts";
import { FitCheck } from "./FitCheck.tsx";
import { ShippedShelf } from "./ShippedShelf.tsx";
import { AmbientBackground } from "./AmbientBackground.tsx";
import { Phone3D } from "./Phone3D.tsx";
import "./hero-studio.css";
import { TiltCard } from "./TiltCard.tsx";
import { AnimatedMetric } from "./AnimatedMetric.tsx";
import { Reveal } from "./Reveal.tsx";
import { ChapterWord, GiantCTA } from "./Editorial.tsx";
import { chess } from "./data/chess.ts";
import { Picture } from "./Picture.tsx";
import { SurfaceWall } from "./SurfaceWall.tsx";
import { DeviceMorph } from "./DeviceMorph.tsx";
import { LauncherButton, openLauncher } from "./Launcher.tsx";
import { excelsiorMarks } from "./data/excelsiorMarks.ts";
import { FieldNotes, SystemStrip } from "./FieldNotes.tsx";
import { CursorAura } from "./CursorAura.tsx";
import { SiteFooter } from "./SiteFooter.tsx";
import { Expandable } from "./Expandable.tsx";
import { SkillsOrbit } from "./SkillsOrbit.tsx";
// data/labs.ts, not LabBench.tsx: these two names are all the homepage wants,
// and taking them from the component put the whole 53 kB bench — instruments,
// scenes and all — in the chunk every visitor to `/` downloads.
import { openLab, type LabKey } from "./data/labs.ts";
import { writing } from "./data/writing.ts";
import { Link, useNavigate } from "@tanstack/react-router";
import { useSectionNav, classifyHash } from "./lib/navigation.ts";
import { statLineExtras, badgesBeyondStatus } from "./lib/projectStatLine.ts";
import { shippedNewestFirst } from "./lib/shipped.ts";
import { homeFastPath, homeDeepPath } from "./data/facets.ts";
import { boardArc } from "./data/beforeTheCode.ts";
import { BoardProfilesGrid } from "./BoardProfiles.tsx";
import { useNow, useSky } from "./lib/useSky.ts";
import { WMO_LABEL } from "./lib/sky.ts";

/**
 * Below-the-fold homepage sections hydrate only once they are within 600px of
 * the viewport (the strategy's default `rootMargin`), instead of all at once
 * in the same synchronous pass as the hero. The server still renders every
 * section's real HTML up front — `<Hydrate>` only defers the CLIENT commit,
 * so a no-JS visitor, a crawler, and the first paint all see the exact same
 * page; only the initial hydration's own scheduler cost gets spread across
 * the scroll instead of paid in one ~2.5s block. See ParticleHero.tsx for the
 * matching idea already shipped for the hero's own 3D scene.
 */
const deferBelowFold = visible();

const SKILL_ICONS: Record<string, string> = {
  "UI & Architecture": "🎨",
  "Concurrency & Data": "⚡",
  "Platform & Systems": "🛰️",
  "Security & Ops": "🔐",
};

// Known multiplatform targets a project's `stack` might declare — matched in
// declared order so the badge row reads like a device lineup, not a bag of tags.
const PLATFORM_ICONS: { match: (s: string) => boolean; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { match: (s) => s === "Android", label: "Android", icon: Smartphone },
  { match: (s) => s === "iOS", label: "iOS", icon: Smartphone },
  { match: (s) => s === "Wear OS", label: "Wear OS", icon: Watch },
  { match: (s) => s === "watchOS", label: "watchOS", icon: Watch },
  { match: (s) => s === "Desktop", label: "Desktop", icon: Monitor },
  { match: (s) => s.startsWith("Web"), label: "Web", icon: Globe },
];

function platformsOf(stack: string[]) {
  return stack.flatMap((s) => {
    const hit = PLATFORM_ICONS.find((p) => p.match(s));
    return hit ? [hit] : [];
  });
}

/**
 * The Build world's sections. Trimmed from seven to four: the bar was carrying
 * seven anchors plus four route links plus a palette plus a CTA, which is not a
 * navigation, it is an index. Skills and Experience are one scroll below Case
 * studies and both are in ⌘K; Writing moved out to its own world entirely.
 *
 * These four are what a recruiter actually navigates to.
 */
const NAV_LINKS = [
  // First on purpose: recruiters are who this site is for, and the fit
  // analyzer is the one thing here they can't get from a PDF.
  { href: "#fit", label: "Fit check" },
  { href: "#work", label: "Case studies" },
  { href: "#projects", label: "Projects" },
];

/**
 * Reads scroll per frame (same rAF-to-DOM pattern as TimelineSpine): fills
 * the progress beam under the nav and marks the section currently in view,
 * so the top bar doubles as a live map of the scroll journey.
 */
function useScrollSpy(): { progressRef: React.RefObject<HTMLDivElement | null>; active: string } {
  const progressRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState("");

  useEffect(() => {
    let raf = 0;
    const ids = NAV_LINKS.map((l) => l.href.slice(1));
    const apply = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (progressRef.current) {
        progressRef.current.style.width = `${max > 0 ? Math.min((window.scrollY / max) * 100, 100) : 0}%`;
      }
      // Current section: the last one whose top has crossed the upper third.
      let current = "";
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.34) current = id;
      }
      setActive(current);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(raf);
    };
  }, []);

  return { progressRef, active };
}

// A curated shortlist for the phone drawer — the sections and sub-worlds worth
// promoting, NOT an index of the site. The index is the surfaces wall, which
// the drawer now opens: `LauncherButton` is `hidden lg:flex`, so before this
// the only way to reach all seventeen surfaces from a phone was a blind
// command-palette search or scrolling 70% of a 20,000px page. A shortlist is
// fine as long as the full list is one tap away; it was not.
const DRAWER_EXTRAS = [
  { href: "/hire", label: "Hire me" },
  { href: "#playground", label: "▶ The Playground" },
  { href: "/ink", label: "The Ink — writing" },
  { href: "#loopdown", label: "The Loopdown" },
  { href: "#resume", label: "Résumé" },
];

function MobileMenu() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { goToSection } = useSectionNav();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const go = (href: string) => {
    setOpen(false);
    const c = classifyHash(href);
    if (c.kind === "section") { goToSection(c.id); return; }
    navigate(c.kind === "project" ? { to: "/project/$slug", params: { slug: c.slug } } : { to: c.to });
  };
  const sheetRef = useRef<HTMLElement>(null);
  const wasOpen = useRef(false);
  // Esc closes the drawer. Focus goes back to the toggle in the effect below,
  // because while the sheet is open the toggle is inert and cannot take focus.
  const closeMenu = () => setOpen(false);
  useInertBackdrop(open, sheetRef);
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      // Move focus into the dialog, lock page scroll behind it.
      sheetRef.current?.querySelector<HTMLElement>("button")?.focus();
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => { document.body.style.overflow = prev; };
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      toggleRef.current?.focus();
    }
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { closeMenu(); return; }
      if (e.key !== "Tab") return;
      const items = Array.from(sheetRef.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? []);
      const target = wrapFocusTarget(items, document.activeElement as HTMLElement | null, e.shiftKey);
      if (target) { e.preventDefault(); target.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <div className="lg:hidden">
      <button
        ref={toggleRef}
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? "mobile-menu" : undefined}
        className="ctrl-icon flex h-10 w-10 flex-col items-center justify-center gap-1.5 rounded-full border border-line"
      >
        <span className="h-px w-4 bg-zinc-300" />
        <span className="h-px w-4 bg-zinc-300" />
      </button>
      {open && (
        <div className="fixed inset-0 z-[70] bg-ink/85 backdrop-blur-md" onClick={closeMenu} role="presentation">
          <nav
            ref={sheetRef}
            id="mobile-menu"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-menu-title"
            className="sheet glass-panel absolute inset-x-4 top-4 rounded-2xl p-5"
            style={{ backgroundColor: "rgba(8, 11, 10, 0.97)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span id="mobile-menu-title" className="font-display text-sm font-bold">
                sid<span className="text-accent">.</span><span className="text-zinc-400">android</span>
              </span>
              <button onClick={closeMenu} aria-label="Close menu" className="ctrl rounded-full border border-line px-2.5 py-1 text-xs text-zinc-400">
                esc
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {[...NAV_LINKS, ...DRAWER_EXTRAS].map((l) => (
                <button
                  key={l.href}
                  onClick={() => go(l.href)}
                  className="ctrl panel-sm px-4 py-3 text-left text-sm font-semibold text-zinc-200 hover:border-accent/50 hover:text-accent"
                >
                  {l.label}
                </button>
              ))}
              <button
                onClick={() => { setOpen(false); openLauncher(); }}
                className="ctrl col-span-2 rounded-xl border border-accent/40 bg-card px-4 py-3 text-sm font-semibold text-accent hover:border-accent"
              >
                All surfaces →
              </button>
              <button
                onClick={() => { setOpen(false); openChat(); }}
                className="ctrl col-span-2 rounded-xl bg-accent px-4 py-3 text-sm font-bold text-ink"
              >
                Ask about my work
              </button>
            </div>
          </nav>
        </div>
      )}
    </div>
  );
}

/**
 * Nav telemetry — where I am and what time it is there, ticking. A portfolio
 * that shows a live local clock reads as a place someone actually is, not a
 * document that was uploaded once. Mono, muted, IST-pinned (the clock is *my*
 * time, not the viewer's — that's the whole point of showing it).
 *
 * R2: consumes the shared `useNow()` (lib/useSky.ts) instead of its own
 * minute-boundary timer, so the whole site ticks off one clock rather than
 * two that can drift (reality-spec.md#P2). Still `null` until mounted — same
 * hydration-safety reasoning, now centralised in the one hook.
 */
function NavClock({ className = "" }: { className?: string }) {
  const now = useNow();
  if (!now) return null;
  const time = now.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return (
    <span className={`items-center gap-2 font-mono text-[11px] tracking-wide text-muted ${className}`}>
      <span className="status-pulse h-1.5 w-1.5 rounded-full bg-accent" />
      <time dateTime={now.toISOString()}>{time} IST</time>
    </span>
  );
}

/**
 * "Lit by the sky over Pune" — the hero device's real caption (reality-spec
 * §6 `/` row), read off the same `useSky()` every other live surface reads.
 * `null` until mount (SSR renders the static floor: nothing here, same
 * NavClock reasoning above), so a clock/weather reading taken on the server
 * never has to agree with one taken moments later on the client.
 */
function HeroSkyCaption() {
  const sky = useSky();
  if (!sky) return null;
  const time = sky.now.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
  const altDeg = Math.round(Math.abs(sky.sun.altitudeDeg));
  const side = sky.sun.altitudeDeg >= 0 ? "above" : "below";
  const weatherLabel = sky.weather ? WMO_LABEL[sky.weather.code] : null;
  return (
    <p className="mt-2 text-center font-mono text-xs tracking-wide text-muted">
      Lit by the sky over Pune, {time} IST, sun {altDeg}° {side} the horizon{weatherLabel ? `, ${weatherLabel}` : ""}.
    </p>
  );
}

function Nav() {
  const { progressRef, active } = useScrollSpy();
  const { goToSection } = useSectionNav();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink/80 backdrop-blur print:hidden">
      {/* max-w-6xl, not the page's max-w-5xl: at 5xl the link row was already
          exactly at capacity (976px of space for 976px of links), so adding
          "Fit check" squeezed two labels onto two lines. A nav bar sitting a
          little wider than the prose column is the cheaper fix — nothing else
          on the page moves, and no existing link had to shrink or leave. */}
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <button
          type="button"
          onClick={() => goToSection("top")}
          className="font-display text-lg font-bold tracking-tight"
          style={{ viewTransitionName: "nav-wordmark" }}
        >
          sid<span className="text-accent">.</span><span className="text-zinc-400">android</span>
        </button>
        {/* Three anchors, and nothing else. The bar used to carry nine items
            and five of them were doors to something already permanently on
            screen or one scroll away: the chat button duplicated the FAB that
            never leaves the viewport, Contact is where the scroll ends anyway,
            and Résumé is in the hero, the footer and ⌘K. What is left is the
            three sections a recruiter actually jumps to, plus the one pill. */}
        <div className="hidden items-center gap-5 text-sm text-zinc-400 lg:flex">
          {NAV_LINKS.map((l) => (
            <button
              key={l.href}
              type="button"
              onClick={() => goToSection(l.href.slice(1))}
              aria-current={active === l.href.slice(1) ? "true" : undefined}
              className={`nav-link transition hover:text-accent ${active === l.href.slice(1) ? "nav-link-active text-accent" : ""}`}
            >
              {l.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          {/* 2xl only. The link row is already at capacity at xl (see the
              max-w-6xl note above) — the clock is a grace note, not something
              worth reflowing the bar for. The hero eyebrow carries it always. */}
          <NavClock className="hidden 2xl:flex" />
          <MobileMenu />
          {/* Hidden below lg: the bar is already at capacity at xl, and on a
              phone the wall itself is a short scroll away. */}
          <LauncherButton className="hidden lg:flex" />
          {/* The bar's one emphasized control, and it is the conversion page.
              This slot used to hold a filled accent copy of the chat FAB, which
              is fixed to the corner of every viewport at every scroll position;
              /hire was a grey text link beside it. */}
          <Link
            to="/hire"
            className="ctrl rounded-full bg-accent px-4 py-2 text-sm font-semibold text-ink hover:bg-accent-dim"
          >
            Hire me
          </Link>
        </div>
      </nav>
      {/* Scroll-progress beam: the journey, measured. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px" aria-hidden>
        <div ref={progressRef} className="nav-progress h-full" style={{ width: 0 }} />
      </div>
    </header>
  );
}

// The hero device switcher's shortlist — read from the registry's own
// `showcase` flag (projects.ts) rather than a second, hand-picked slug list
// here. A project earns a slot in the registry, not in App.tsx.
const HERO_PROJECTS = projects.filter((p) => p.showcase && p.heroShot);
const HERO_SHOTS: Record<string, string> = Object.fromEntries(
  HERO_PROJECTS.map((p) => [p.slug, p.heroShot!]),
);

function Hero() {
  const { goToSection } = useSectionNav();
  const [selectedSlug, setSelectedSlug] = useState<string>(HERO_PROJECTS[0]?.slug ?? "doori");
  const selectedProject = HERO_PROJECTS.find((project) => project.slug === selectedSlug)!;
  return (
    <section id="top" className="hero-studio section-y relative mx-auto grid max-w-7xl items-center gap-12 px-6 lg:grid-cols-[minmax(0,1fr)_minmax(390px,0.88fr)]">
      <div className="hero-studio-copy">
        {/* rise-in-lcp on every block of hero text, not just one element. The
            eyebrow carries no animation-delay, so it is the FIRST thing the
            page would paint — and while it is fading it counts as nothing
            painted at all, which pushes First Contentful Paint out by the
            length of the animation as surely as it pushed LCP out. See the
            rise-in-lcp comment in index.css. */}
        <p className="hero-eyebrow rise-in rise-in-lcp mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-400">
          <span className="flex items-center gap-2">
            <MapPin size={14} className="text-accent" /> {profile.location} · {profile.title}
          </span>
          {/* A live local clock — this is a place someone is, right now, not a
              document that got uploaded once. */}
          <NavClock className="flex" />
        </p>
        {/* rise-in-lcp, not rise-in: this heading was the page's LCP element
            and must be paintable from the first frame. See index.css. */}
        <h1 className="rise-in rise-in-lcp rise-in-1 font-display max-w-3xl text-hero font-bold tracking-tight">
          I take Android apps from <span className="hero-shimmer">prototype to platform.</span>
        </h1>
        <Typewriter />
        {/* The LCP element MOVED here. On a phone this paragraph wraps to more
            lines than the headline does, so it is the largest painted block in
            the viewport — and it was still on plain `rise-in`, fading from
            opacity 0 behind a 0.16s delay. Measured on the live domain: LCP
            4.24s of which 3,600ms was render delay on this one <p>, with
            nothing actually blocking. Same one-class fix the h1 already had. */}
        <p className="rise-in rise-in-lcp rise-in-2 mt-5 max-w-2xl text-lg leading-relaxed text-zinc-300">
          {profile.intro}
        </p>
        <div className="rise-in rise-in-3 mt-8 flex flex-wrap gap-3">
          <Link to="/project/$slug" params={{ slug: selectedSlug }} className="hero-studio-primary">Explore my work <ArrowUpRight size={17} aria-hidden="true" /></Link>
          <button
            type="button"
            onClick={() => goToSection("fit")}
            className="flex items-center gap-2 rounded-full border border-line px-6 py-2.5 font-semibold text-zinc-200 transition hover:border-accent hover:text-accent"
          >
            <Target size={15} /> Paste a job description
          </button>
          <Link
            to="/resume"
            style={{ viewTransitionName: "resume-hero" }}
            className="rounded-full border border-line px-6 py-2.5 font-semibold text-zinc-200 transition hover:border-accent hover:text-accent"
          >
            View résumé
          </Link>
        </div>
        <p className="rise-in rise-in-3 mt-6 text-xs text-muted">{profile.availability}</p>
        <nav className="hero-studio-paths" aria-label="Explore the portfolio">
          <Link to="/map"><span>01</span> Connected work <ArrowUpRight size={14} /></Link>
          <Link to="/blueprint"><span>02</span> Architecture <ArrowUpRight size={14} /></Link>
          <Link to="/playground"><span>03</span> Enter the world <ArrowUpRight size={14} /></Link>
        </nav>
        <LiveTicker />
      </div>
      <div className="hero-studio-stage">
        <div className="hero-studio-meta" aria-hidden="true"><span>SID / MOBILE ENGINEERING</span><span>0{HERO_PROJECTS.indexOf(selectedProject) + 1} / 0{HERO_PROJECTS.length}</span></div>
        <div className="hero-studio-object"><span className="hero-studio-watermark" aria-hidden="true">BUILD.</span><Phone3D key={selectedSlug} shot={{ src: HERO_SHOTS[selectedSlug], label: selectedProject.name }} /><span className="hero-studio-caption" aria-hidden="true">REAL PRODUCTS · SHARED FOUNDATIONS</span></div>
        <HeroSkyCaption />
        <div className="hero-studio-dossier" aria-live="polite">
          <div>
            <p className="hero-studio-kicker">Selected build / {selectedSlug.replace("-", " ")}</p>
            <h2 className="font-display text-2xl font-bold text-zinc-100">{selectedProject.name}</h2>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-zinc-300">{selectedProject.tagline}</p>
          </div>
          <Link to="/project/$slug" params={{ slug: selectedSlug }} className="hero-studio-open">
            Explore case study <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <div className="hero-studio-selector" role="group" aria-label="Choose a project to preview">
          {HERO_PROJECTS.map((project, index) => (
            <button key={project.slug} type="button" aria-pressed={project.slug === selectedSlug}
              onClick={() => setSelectedSlug(project.slug)}>
              <span className="hero-studio-index">0{index + 1}</span><span>{project.name}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

// Three lines, each saying something the metrics band 250px below does not.
// The fourth was "GPS 50% → 95% · crashes -85%", which is metrics[1] and
// metrics[2] typed out again, hardcoded, one screen above the band itself.
const IDENTITY_LINES = [
  "platform owner · 50k+ MAU fintech",
  "5 platforms · one Kotlin codebase",
  "an engineer who writes",
];

/** Cycling typewriter identity line; reduced motion gets the first line, static. */
function Typewriter() {
  const [text, setText] = useState(IDENTITY_LINES[0]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let line = 0;
    let len = IDENTITY_LINES[0].length;
    let deleting = false;
    let timer = 0;
    const tick = () => {
      const current = IDENTITY_LINES[line];
      len += deleting ? -1 : 1;
      setText(current.slice(0, len));
      let delay = deleting ? 26 : 44;
      if (!deleting && len === current.length) {
        deleting = true;
        delay = 2600;
      } else if (deleting && len === 0) {
        deleting = false;
        line = (line + 1) % IDENTITY_LINES.length;
        delay = 350;
      }
      timer = window.setTimeout(tick, delay);
    };
    timer = window.setTimeout(tick, 2200);
    return () => clearTimeout(timer);
  }, []);

  return (
    <p className="rise-in rise-in-2 mt-4 h-5 font-mono text-sm text-accent2">
      {/* aria-label isn't a permitted attribute on a plain <p> (no naming
          role) — a genuine sr-only text node reads the same to AT without
          fighting the ARIA-in-HTML spec. */}
      <span className="sr-only">{IDENTITY_LINES.join(" · ")}</span>
      <span aria-hidden>
        {"> "}
        {text}
        <span className="boot-caret">▌</span>
      </span>
    </p>
  );
}

/** Animated circuit divider — a signal pulse traveling the seam between sections.
 *  Three fixed nodes along the line blink as the traveling pulse reaches
 *  them, in step with the same 8s loop `.circuit-line::after` already runs —
 *  the control-room telemetry read of "a signal just passed this point,"
 *  rather than a second, unrelated animation sharing the seam. */
function Circuit() {
  return (
    <div aria-hidden className="mx-auto max-w-5xl px-6">
      <div className="circuit-line">
        {/* Delays are where the traveling band (left: -12% → 112% over 8s)
            passes each node's position: ((pos + 12) / 124) * 8s. */}
        <span className="circuit-node" style={{ left: "20%", animationDelay: "2.06s" }} />
        <span className="circuit-node" style={{ left: "50%", animationDelay: "4s" }} />
        <span className="circuit-node" style={{ left: "80%", animationDelay: "5.94s" }} />
      </div>
    </div>
  );
}

/** Live pulse under the hero: the latest ship and the latest field note. */
function LiveTicker() {
  const { goToSection } = useSectionNav();
  const latestShip = shippedNewestFirst[0];
  const latestPost = writing.lessons.find((l) => l.status === "published" && l.live);
  if (!latestShip && !latestPost) return null;
  return (
    <div className="rise-in rise-in-3 mt-5 flex flex-wrap items-center gap-x-5 gap-y-1.5 font-mono text-[11px] text-muted">
      <span className="flex items-center gap-1.5">
        <span className="status-pulse h-1.5 w-1.5 rounded-full bg-accent" /> live
      </span>
      {latestShip && (
        <button type="button" onClick={() => goToSection("projects")} className="transition hover:text-accent">
          ▲ shipped · {latestShip.title}
        </button>
      )}
      {latestPost && (
        <a href={latestPost.live} target="_blank" rel="noreferrer" className="transition hover:text-accent2">
          ✎ latest note · {latestPost.title}
        </a>
      )}
      <Link
        to="/compose"
        className="transition hover:text-accent"
        title="A live Jetpack Compose editor, built into this page"
      >
        ▶ play · live Compose editor
      </Link>
    </div>
  );
}

// Every headline number links to the section that proves it.
const METRIC_TARGETS = ["#experience", "#work", "#work", "#work"];

function Metrics() {
  const { goToSection } = useSectionNav();
  return (
    <section className="border-y border-line bg-surface">
      <Reveal>
        <div className="mx-auto grid max-w-5xl grid-cols-1 divide-y divide-line px-6 py-4 sm:grid-cols-2 sm:divide-y-0 sm:divide-x sm:py-10 lg:grid-cols-4">
          {metrics.map((m, i) => (
            <button
              key={m.label}
              type="button"
              onClick={() => goToSection((METRIC_TARGETS[i] ?? "#work").slice(1))}
              title="See the work behind this number"
              className="group block w-full rounded-xl text-left transition hover:bg-card/60"
            >
              <AnimatedMetric metric={m} />
            </button>
          ))}
        </div>
      </Reveal>
    </section>
  );
}

/** Native-disclosure expander: approach bullets stay one click away. */
function HowExpander({ items }: { items: string[] }) {
  return (
    <details className="expander mt-4">
      <summary className="cursor-pointer select-none text-sm font-semibold text-accent/80 transition hover:text-accent">
        How I did it
      </summary>
      <ul className="mt-3 space-y-2 text-sm leading-relaxed text-zinc-300">
        {items.map((a) => (
          <li key={a} className="flex gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent/70" />
            {a}
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * Projects that are a repository rather than an app you can run: the two KMP
 * libraries, this site, and the writing repo. They render as repo cards in
 * #source one section below, which is the idiom that suits them; carrying them
 * here as well made eight of the page's GitHub URLs appear twice, 1,800px
 * apart, in two different card shapes. They keep their /project/$slug pages,
 * their footer "Builds" entries and their ⌘K rows.
 */
const REPO_ONLY = new Set(["portfolio", "kmp-family", "the-loopdown"]);
/** Cards with media on the home page; every other project is an index row. */
const FEATURED_PROJECTS = 2;
/** Case-study cards on the home page; the rest are index rows. */
const FEATURED_CASES = 2;
const homeProjects = projects.filter((p) => !REPO_ONLY.has(p.slug));

// Case study → its Lab Bench experiment.
const LAB_OF: Record<string, LabKey> = {
  "gps-accuracy": "signal",
  "crash-reduction": "crashes",
  "compose-migration": "recompose",
  "white-label": "theme",
};

function CaseStudies() {
  // Four equal stat-led cards, one idiom. Doori used to lead this section as
  // a full-bleed media banner that navigated to /project/doori, the same
  // destination as its card in #projects one section below, carrying the same
  // three field-note chips. It is an open-source build, not a Dice-era
  // employer outcome, so it belongs in the section whose own copy says so.
  const navigate = useNavigate();
  const rest = caseStudies.filter((cs) => cs.slug !== "doori");
  return (
    <section id="work" className="section-y mx-auto max-w-5xl px-6">
      <ChapterWord>Case studies</ChapterWord>
      <Reveal>
        <p className="section-eyebrow mb-2">// featured work</p>
        <h2 className="font-display mb-2 text-h2 font-bold tracking-tight">Case studies</h2>
        <p className="mb-10 text-zinc-400">
          The work behind the numbers. Ask the chatbot for more depth on any of these.
        </p>
      </Reveal>

      <div className="grid gap-6 sm:grid-cols-2">
        {rest.slice(0, FEATURED_CASES).map((cs, i) => (
          <Reveal key={cs.slug} className="h-full" delay={(i % 2) * 120}>
            <TiltCard>
              <article id={cs.slug} className="panel card-elevated group flex h-full scroll-mt-24 flex-col p-6 transition hover:border-accent/50">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-display text-metric font-bold leading-none text-accent">{cs.metric}</p>
                  {/* Ornamental index, deliberately a ghost at 10% accent
                      (1.18:1). It is texture, not content — the card already
                      states its metric and title, and "02" tells a reader
                      nothing DOM order doesn't.
                      Rendered as generated content via CSS, not a text node.
                      aria-hidden alone does NOT satisfy the contrast rule and
                      shouldn't: hiding text from assistive tech doesn't help
                      the low-vision users who still see it. WCAG 1.4.3 exempts
                      decoration, and `content:` is how you actually declare
                      that — the alternative was brightening a watermark to 3:1
                      until it stopped being a watermark.
                      It escaped the gate for so long only because it sits
                      below the fold, where the reveal left it unscanned. */}
                  <span
                    aria-hidden="true"
                    data-index={String(i + 2).padStart(2, "0")}
                    className="card-index font-display select-none text-4xl font-black leading-none text-accent/10"
                  />
                </div>
                <h3 className="font-display mt-2 text-lg font-bold">{cs.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">{cs.problem}</p>
                <p className="mt-3 text-sm font-medium text-zinc-200">{cs.outcome}</p>
                <HowExpander items={cs.approach} />
                {/* One action pill per card, and it is the one thing here a
                    hiring manager cannot get anywhere else. The "ask my AI
                    about this" chip that used to sit beside it was the fourth
                    copy of a control the section intro already offers in prose
                    and the FAB offers at every scroll position. */}
                <div className="mt-4 flex flex-wrap gap-2">
                  {LAB_OF[cs.slug] && (
                    <button
                      onClick={(e) => { e.stopPropagation(); openLab(LAB_OF[cs.slug]); navigate({ to: "/lab" }); }}
                      className="flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-[11px] font-bold text-accent transition hover:bg-accent/20"
                    >
                      ▶ watch it work, live
                    </button>
                  )}
                </div>
                <FieldNotes slug={cs.slug} className="mt-4" />
                <div className="mt-auto flex flex-wrap gap-2 pt-5">
                  {cs.tags.map((t) => (
                    <span key={t} className="rounded-full border border-line px-2.5 py-0.5 text-xs text-zinc-400">
                      {t}
                    </span>
                  ))}
                </div>
              </article>
            </TiltCard>
          </Reveal>
        ))}
      </div>
      <div className="design-notes mt-8" role="group" aria-label="More case studies">
        {rest.slice(FEATURED_CASES).map((cs) => (
          <details key={cs.slug} id={cs.slug} name="more-cases" className="design-note scroll-mt-24">
            <summary>
              <span className="design-note-index">{cs.metric}</span>
              <span className="design-note-title">{cs.title}</span>
            </summary>
            <p className="design-note-body">{cs.problem}</p>
            <p className="design-note-body font-medium">{cs.outcome}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function Projects() {
  const navigate = useNavigate();
  const { goToSection } = useSectionNav();
  return (
    <section id="projects" className="border-t border-line bg-surface">
      <div className="section-y mx-auto max-w-5xl px-6">
        <ChapterWord>Things I've built</ChapterWord>
        <Reveal>
          <p className="section-eyebrow mb-2">// projects & open source</p>
          <h2 className="font-display mb-2 text-h2 font-bold tracking-tight">Things I've built</h2>
          <p className="mb-10 text-zinc-400">
            Open-source apps built outside employer work, shipped end-to-end. The libraries
            and tooling underneath them are in The Source, below.
          </p>
        </Reveal>
        <div className="grid gap-6 sm:grid-cols-2">
          {homeProjects.slice(0, FEATURED_PROJECTS).map((p, i) => {
            const externalHref = p.links[0]?.url;
            const go = () => {
              if (p.detail) { navigate({ to: "/project/$slug", params: { slug: p.slug } }); return; }
              if (externalHref) window.open(externalHref, "_blank", "noreferrer");
            };
            const platforms = platformsOf(p.stack);
            // A playable web build is a fact the data already carries:
            // `liveUrl` is documented Web-only (see ProjectTarget in
            // profile.ts), so the presence of one IS the badge. The hand-kept
            // Set beside it had never been told about the portfolio target.
            const isLive = !!p.targets?.some((t) => t.liveUrl);
            // Only the part the bracketed status has NOT already said.
            const statLine = statLineExtras(p.slug, p.status);
            const media = cardMedia[p.slug];
            return (
            <Reveal key={p.slug} className="h-full" delay={(i % 2) * 120}>
              <TiltCard>
                {/* A div, not an <article>. `role="link"` is not an allowed
                    role on <article> — it has an implicit `article` role that
                    ARIA will not let a link override, and Lighthouse flags
                    every one of these cards on the live site. The card really
                    is a link and never was an article, so the element follows
                    the role rather than the role fighting the element. */}
                <div
                  onClick={go}
                  role="link"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }}
                  className="panel card-elevated group flex h-full cursor-pointer flex-col overflow-hidden transition hover:-translate-y-1 hover:border-accent/50"
                >
                  {media && (
                    <div className="relative h-44 shrink-0 overflow-hidden border-b border-line bg-void">
                      {/* object-center, and no focal override: the heroes are
                          authored at this band's own aspect, so there is no
                          "best slice" to choose any more. The scrim stays as a
                          seam softener into the text block below. */}
                      <Picture
                        src={media.src}
                        alt={media.alt}
                        className="absolute inset-0 h-full w-full object-cover object-center transition duration-500 group-hover:scale-[1.03]"
                      />
                      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-t from-card/60 via-transparent to-transparent" />
                    </div>
                  )}
                  <div className="flex grow flex-col p-6">
                  {/* Filing row: name left, bracketed status right, hairline
                      under. The bracket makes the grid read as an index rather
                      than a stack of loose cards. */}
                  <div className="meta-row flex-wrap gap-y-1">
                    {/* Shared-element morph: this title lifts into the /project/$slug
                        hero <h1> of the same name. Keyed by slug so each card morphs
                        to its own detail, and unique across the page. */}
                    <h3
                      className="font-display text-xl font-bold transition group-hover:text-accent"
                      style={{ viewTransitionName: `project-title-${p.slug}` }}
                    >
                      {p.name}
                    </h3>
                    <span className="meta-row-tag">[&nbsp;{p.status}&nbsp;]</span>
                  </div>
                  <p className="mt-3 text-sm font-medium text-accent">{p.tagline}</p>
                  {statLine && (
                    <p className="mt-2 flex flex-wrap items-center gap-x-2 font-mono text-[11px] text-muted">
                      <span><span className="text-accent2">◇</span> {statLine}</span>
                      {p.slug in projectStats && (
                        <span onClick={(e) => e.stopPropagation()}>
                          <EvidenceChip
                            file="projectStats.ts"
                            stamp={projectStatsGeneratedAt}
                            source="repo settings.gradle.kts + README"
                          />
                        </span>
                      )}
                    </p>
                  )}
                  {platforms.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      {platforms.map(({ label, icon: Icon }) => (
                        <span
                          key={label}
                          title={label}
                          className="flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-1 text-[10px] font-medium text-muted"
                        >
                          <Icon size={11} />
                          {label}
                        </span>
                      ))}
                      {isLive && (
                        <span
                          title="Playable web build"
                          className="live-badge flex items-center gap-1 rounded-full border border-accent/40 px-2 py-1 text-[10px] font-semibold text-ink"
                        >
                          <Play size={10} fill="currentColor" /> Live
                        </span>
                      )}
                    </div>
                  )}
                  <p className="mt-3 text-sm leading-relaxed text-zinc-400">{p.description}</p>
                  {/* The highlights bullets used to render here behind an
                      "+2 more" expander, which is what turned each card into a
                      small case study: eight of them made #projects 6,832px on
                      its own, nearly a third of a 23,000px homepage. Every one
                      of those bullets is already on /project/<slug>, in full
                      and in context, which is where the "View case study →"
                      below goes. The card keeps what makes someone WANT to
                      click — name, status, the one-line pitch, the platforms
                      it runs on — and stops trying to be the page it links to. */}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {badgesBeyondStatus(p.badges, p.status).map((b) => (
                      <span key={b} className="rounded-full border border-line px-2.5 py-0.5 text-xs text-zinc-400">
                        {b}
                      </span>
                    ))}
                  </div>
                  <FieldNotes slug={p.slug} className="mt-3" />
                  <SystemStrip slug={p.slug} className="mt-3" />
                  <div className="mt-auto flex flex-wrap items-center gap-3 pt-5">
                    {p.detail && (
                      <span className="flex items-center gap-1 text-sm font-semibold text-accent group-hover:text-accent-dim">
                        View case study →
                      </span>
                    )}
                    {p.links.map((l) => {
                      const linkClass = "flex items-center gap-1 py-1 text-sm font-semibold text-zinc-400 transition hover:text-accent";
                      if (!l.url.startsWith("#")) {
                        return (
                          <a key={l.url} href={l.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className={linkClass}>
                            {l.label} <ArrowUpRight size={14} />
                          </a>
                        );
                      }
                      const c = classifyHash(l.url);
                      if (c.kind === "section") {
                        return (
                          <button key={l.url} type="button" onClick={(e) => { e.stopPropagation(); goToSection(c.id); }} className={linkClass}>
                            {l.label} <ArrowUpRight size={14} />
                          </button>
                        );
                      }
                      const to = c.kind === "project" ? "/project/$slug" : c.to;
                      const params = c.kind === "project" ? { slug: c.slug } : undefined;
                      return (
                        <Link key={l.url} to={to} params={params} onClick={(e) => e.stopPropagation()} className={linkClass}>
                          {l.label} <ArrowUpRight size={14} />
                        </Link>
                      );
                    })}
                  </div>
                  </div>
                </div>
              </TiltCard>
            </Reveal>
            );
          })}
        </div>
        {/* Featured plus index: the first cards carry media and the pitch, the rest
            are one hairline row each. Eight full cards was 2,400px; the index
            keeps every project one tap away at a fraction of that. */}
        <ul className="project-index mt-8" aria-label="More projects">
          {homeProjects.slice(FEATURED_PROJECTS).map((p) => {
            const href = p.links[0]?.url;
            const inner = (
              <>
                <span className="project-index-name">{p.name}</span>
                <span className="project-index-tag">{p.tagline}</span>
                <span className="project-index-status">[&nbsp;{p.status}&nbsp;]</span>
              </>
            );
            return (
              <li key={p.slug}>
                {/* A private project has no outbound link, but every project has its own /project page.
                    Without this branch the row became an <a> with no href, which failed Lighthouse's
                    crawlable-anchors audit (SEO 0.92 against the 0.95 gate) for three rows. */}
                {p.detail || !href ? (
                  <Link to="/project/$slug" params={{ slug: p.slug }} className="project-index-row">{inner}</Link>
                ) : (
                  <a href={href} target="_blank" rel="noreferrer" className="project-index-row">{inner}</a>
                )}
              </li>
            );
          })}
        </ul>
        {/* A "Recently shipped" changelog used to close this section: nine
            entries, every one of them a restatement of a card 2,551px above it,
            under a heading that collided by name with the real #shipped shelf.
            The data is untouched: the hero ticker and the terminal's `shipped`
            command both still read it. */}
      </div>
    </section>
  );
}

/**
 * The vertical spine's accent fill tracks scroll progress through the
 * timeline — a lightweight rAF-to-DOM readout.
 */
function TimelineSpine({ trackRef }: { trackRef: React.RefObject<HTMLDivElement | null> }) {
  const fillRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const track = trackRef.current;
    const fill = fillRef.current;
    if (!track || !fill) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      fill.style.height = "100%";
      return;
    }
    let raf = 0;
    const apply = () => {
      raf = 0;
      const rect = track.getBoundingClientRect();
      const progressed = Math.min(Math.max(window.innerHeight * 0.7 - rect.top, 0), rect.height);
      fill.style.height = `${((progressed / rect.height) * 100).toFixed(1)}%`;
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(raf);
    };
  }, [trackRef]);

  return (
    <div className="pointer-events-none absolute bottom-3 left-3 top-3 w-px" aria-hidden>
      <div className="timeline-spine absolute inset-0" />
      <div ref={fillRef} className="timeline-fill absolute left-0 top-0 w-px" style={{ height: 0 }} />
    </div>
  );
}

function ExperienceSection() {
  const trackRef = useRef<HTMLDivElement>(null);
  return (
    <section id="experience" className="border-t border-line bg-surface">
      <div className="section-y mx-auto max-w-5xl px-6">
        <ChapterWord>Experience</ChapterWord>
        <Reveal>
          <p className="section-eyebrow mb-2">// background</p>
          <h2 className="font-display mb-10 text-h2 font-bold tracking-tight">Experience</h2>
        </Reveal>
        <div ref={trackRef} className="relative space-y-6 pl-8 sm:pl-10">
          <TimelineSpine trackRef={trackRef} />
          {experience.map((job, jobIndex) => (
            <Reveal key={job.company}>
              <div className="relative">
                <span className="timeline-dot absolute -left-8 top-1.5 h-3 w-3 rounded-full border-2 border-accent bg-ink sm:-left-10" />
                <div className="panel card-elevated p-5 transition hover:border-accent/40 sm:p-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <h3 className="font-display text-xl font-bold">
                      {job.role} <span className="text-accent">@ {job.company}</span>
                    </h3>
                    <span className="rounded-full border border-line px-2.5 py-0.5 text-xs text-zinc-400">{job.period}</span>
                  </div>
                  <ul className="mt-3 space-y-2 text-sm leading-relaxed text-zinc-300">
                    <Expandable
                      items={job.points}
                      visibleCount={jobIndex === 0 ? 3 : 1}
                      renderItem={(p) => (
                        <li key={p.text} className="flex gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent/70" />
                          <span>
                            {p.label && <strong className="text-zinc-100">{p.label}: </strong>}
                            {p.text}
                          </span>
                        </li>
                      )}
                    />
                  </ul>
                </div>
              </div>
            </Reveal>
          ))}
          <Reveal>
            <div className="relative">
              <span className="timeline-dot absolute -left-8 top-1.5 h-3 w-3 rounded-full border-2 border-accent2 bg-ink sm:-left-10" />
              <div className="panel card-elevated p-5 transition hover:border-accent2/40 sm:p-6">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <h3 className="font-display text-xl font-bold">
                    {education.degree} <span className="text-accent2">@ {education.school}</span>
                  </h3>
                  <span className="rounded-full border border-line px-2.5 py-0.5 text-xs text-zinc-400">{education.period}</span>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

// Each skill group points at the work that proves it — synergy, not a tag soup.
const PROVEN_IN: Record<string, { label: string; href: string }[]> = {
  "UI & Architecture": [
    { label: "~87% UI-layer Compose migration", href: "#work" },
    { label: `Doori · ${projectStats.doori.modules} modules`, href: "#project/doori" },
  ],
  "Concurrency & Data": [
    { label: "-85% crashes", href: "#work" },
    { label: "The Coroutine Court", href: "#loopdown" },
  ],
  "Platform & Systems": [
    { label: "Doori · 5 platforms", href: "#project/doori" },
    { label: "Shared foundation", href: "#projects" },
  ],
  "Security & Ops": [
    { label: "PaymentsLab-KMP", href: "#project/paymentslab-kmp" },
    { label: "White-label · 80% faster", href: "#work" },
  ],
};

function Skills() {
  const [active, setActive] = useState<string | null>(null);
  const chips = useMemo(() => skills.flatMap((s) => s.items.map((item) => ({ item, group: s.group }))), []);
  const toggle = (group: string) => setActive((v) => (v === group ? null : group));
  const { goToSection } = useSectionNav();

  return (
    <section id="skills" className="section-y mx-auto max-w-5xl px-6">
      <Reveal>
        <p className="section-eyebrow mb-2">// tech stack</p>
        <h2 className="font-display mb-2 text-h2 font-bold tracking-tight">Skills</h2>
        <p className="mb-8 text-zinc-400">Filter by area, spin the orbit, or just hover the cloud.</p>
      </Reveal>

      <SkillsOrbit active={active} onSelect={toggle} />

      <Reveal>
        <div className="flex flex-wrap gap-2">
          {skills.map((s) => (
            <button
              key={s.group}
              type="button"
              aria-pressed={active === s.group}
              onClick={() => toggle(s.group)}
              className={`flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-semibold transition ${
                active === s.group
                  ? "border-accent bg-accent/15 text-accent"
                  : "border-line text-zinc-400 hover:border-accent/40 hover:text-zinc-200"
              }`}
            >
              {SKILL_ICONS[s.group] && <span aria-hidden>{SKILL_ICONS[s.group]}</span>}
              {s.group}
            </button>
          ))}
        </div>
      </Reveal>

      {active && PROVEN_IN[active] && (
        <div className="fade-in mt-5 flex flex-wrap items-center gap-2">
          <span className="kicker">proven in</span>
          {PROVEN_IN[active].map((p) => {
            const provenClass = "rounded-full border border-accent/30 bg-accent/5 px-3 py-1 text-xs text-accent/90 transition hover:border-accent hover:text-accent";
            const c = classifyHash(p.href);
            if (c.kind === "section") {
              return (
                <button key={p.label} type="button" onClick={() => goToSection(c.id)} className={provenClass}>
                  {p.label} →
                </button>
              );
            }
            const to = c.kind === "project" ? "/project/$slug" : c.to;
            const params = c.kind === "project" ? { slug: c.slug } : undefined;
            return (
              <Link key={p.label} to={to} params={params} className={provenClass}>
                {p.label} →
              </Link>
            );
          })}
        </div>
      )}

      <Disclose label="Every skill, as a list" hint={`${chips.length} items`}>
      <Reveal delay={100}>
        <div className="mt-2 flex flex-wrap gap-2.5">
          {chips.map(({ item, group }) => {
            const dimmed = active !== null && active !== group;
            const highlighted = active === group;
            return (
              <span
                key={item}
                className={`tag-chip rounded-full border px-3.5 py-1.5 text-sm ${
                  highlighted
                    ? "border-accent/60 bg-accent/10 text-accent"
                    : "border-line bg-card text-zinc-300 hover:border-accent/40 hover:text-zinc-100"
                }`}
                style={{ opacity: dimmed ? 0.32 : 1 }}
              >
                {item}
              </span>
            );
          })}
        </div>
      </Reveal>
      </Disclose>
    </section>
  );
}

function Contact() {
  return (
    <section id="contact" className="relative overflow-hidden border-t border-line">
      <div className="aurora pointer-events-none absolute inset-0" aria-hidden />
      <Reveal className="section-y relative mx-auto max-w-5xl px-6 text-center">
        <span className="mx-auto flex w-fit items-center gap-2 rounded-full border border-line bg-card/80 px-4 py-1.5 text-xs font-medium text-zinc-300 backdrop-blur">
          <span className="status-pulse h-2 w-2 rounded-full bg-accent" />
          {profile.availability}
        </span>
        <h2 className="font-display mt-6 text-h2 font-bold tracking-tight">Hiring for a senior Android role?</h2>
        <p className="mx-auto mt-4 max-w-xl text-zinc-400">
          Ask Panda anything about my work, or reach out directly. I reply fast.
        </p>
        {/* The ask, sized like it matters, and the one control the sentence
            above it names. A five-chip row used to sit here (copy email,
            Résumé, GitHub, LinkedIn, my writing): four of the five resolve to
            destinations the site footer at the end of the page carries in full, so the
            page's closing frame was one giant CTA surrounded by five smaller
            competitors, immediately above forty-eight more. The chat door is
            the one thing the row did NOT have and the copy did promise. */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          <GiantCTA label="Let's talk" href={`mailto:${profile.email}`} sub={profile.email} />
          <button
            type="button"
            onClick={() => openChat()}
            className="flex items-center gap-2 rounded-full border border-line px-6 py-2.5 font-semibold text-zinc-200 transition hover:border-accent hover:text-accent"
          >
            <MessageCircle size={16} /> Ask about my work
          </button>
        </div>
      </Reveal>
    </section>
  );
}

/**
 * The doorway into the other world. Not a teaser card — a threshold: the
 * ground warms from control-room green-black into sepia across a full-bleed
 * seam, and the panel below it is already wearing the ink palette. You can see
 * the other life from here before you decide to walk into it.
 */
/**
 * How many of his Excelsior pieces are actually readable on this site.
 *
 * The copy below said "Four published stories, all readable here". Six carry
 * kind "wrote" and five of those have a readSlug — the Cover Prologue has no
 * reader page — so the sentence undercounted the work by one while claiming
 * "all readable here", which is the specific pairing that makes it wrong
 * rather than merely conservative. Derived now, because a number typed into a
 * paragraph next to the data that decides it is a drift waiting to happen.
 */
const READABLE_PIECES = excelsiorMarks.filter((m) => m.kind === "wrote" && m.readSlug).length;
const COUNT_WORD = ["no", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];

function InkDoorway() {
  return (
    <section id="writing" className="border-t border-line">
      <div className="ink-threshold" aria-hidden />
      <div className="ink-world">
        <div className="section-y mx-auto max-w-5xl px-6">
          <p className="kicker-accent">// before the code</p>
          <h2 className="font-display mt-3 text-h2">The Ink</h2>
          <p className="mt-4 max-w-2xl leading-relaxed" style={{ color: "var(--color-text-dim)" }}>
            Before the Android work there were three years of a college magazine and a literary
            society — English Editor, then Joint Chief Editor of a 128-page edition shipped entirely
            remotely. {COUNT_WORD[READABLE_PIECES] ?? READABLE_PIECES} published stories, all readable here, and the pieces the board wrote
            about me. It's a different life, so it gets a different room.
          </p>
          {/* boardArc used to be a caption at the bottom of WritingSection, a
              section only a visitor who already clicked into /ink ever saw.
              It's the strongest line on the property (three years of EB
              parodies read as one arc), so it belongs on the path everyone
              is already on, not filed behind a door most visitors never
              open. */}
          <blockquote className="mt-2 mb-8 max-w-2xl border-l-2 border-accent/40 pl-4 text-sm italic leading-relaxed text-zinc-400">
            "{boardArc}"
          </blockquote>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/ink"
              className="rounded-full bg-accent px-6 py-2.5 font-semibold text-ink transition hover:bg-accent-dim"
            >
              Enter The Ink →
            </Link>
            <Link
              to="/excelsior"
              search={{ year: 2021, page: 44 }}
              className="rounded-full border border-line px-6 py-2.5 font-semibold transition hover:border-accent"
              style={{ color: "var(--color-text-dim)" }}
            >
              Read "The Loopdown"
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * so-p1-soul-surfaced (site-overhaul-design.md §3.4): EB Profiles as a
 * registry facet of their own on the Deep path, not a pointer at /ink#board.
 * facets.ts's `board` facet now points here (`to: "/", hash: "board"`), so
 * the rail, ⌘K and InstrumentView land a visitor on this section directly
 * instead of routing them through the ink doorway first.
 *
 * The cards are BoardProfiles.tsx's `BoardProfilesGrid` — the same component
 * /ink's WritingSection renders — so this is reach, not a second copy: /ink
 * stays the deep home for the magazine and the societies around it, this
 * section is the direct path in.
 */
function EbProfiles() {
  return (
    <section id="board" className="border-t border-line bg-surface">
      <div className="section-y mx-auto max-w-5xl px-6">
        <Reveal>
          <p className="section-eyebrow mb-2">// how the board wrote me</p>
          <h2 className="font-display mb-2 text-h2 font-bold tracking-tight">EB Profiles</h2>
          <p className="mb-2 max-w-2xl text-zinc-400">
            Three years on MANIT's Editorial Board closed each edition with EB Profiles: every
            member gets one question, answered by a teammate impersonating them. Affectionate,
            unsparing, and not written by me, which is the only reason they're worth reading.
            Trimmed here to keep other people's names out of it; each card opens the scanned page
            it came from.
          </p>
          <BoardProfilesGrid />
          <p className="mt-6 max-w-2xl text-sm text-zinc-400">
            The magazine these came from, and the societies around it, are at{" "}
            <Link
              to="/ink"
              className="font-semibold text-accent underline decoration-accent/40 underline-offset-2 transition hover:decoration-accent"
            >
              The Ink
            </Link>
            .
          </p>
        </Reveal>
      </div>
    </section>
  );
}

/**
 * The one "go poke at something" doorway — collapsed from the two teasers
 * (Playground, Chess) that used to sit back to back answering the same
 * impulse. No canvases and no tables here, so it still costs the main scroll
 * nothing; the full chess analysis (thesis decile table, repertoire drift,
 * "the cast") lives behind `/chess`'s Findings tab.
 *
 * `id="surfaces"`, not `id="chess"`. It kept the chess id through the merge of
 * the two teasers, which was right then and stopped being right the moment the
 * wall moved in: the section is fifteen tiles covering every route on the site,
 * and one paragraph of them is about chess. An anchor named for the paragraph
 * sent ⌘K's "The Board", the terminal's `go chess` and a legacy `/#chess` link
 * to a wall. They now reach the /chess room, which is what all three meant.
 */
function Doorway() {
  const { thesis, totals } = chess;
  return (
    <section id="surfaces" className="border-t border-line bg-surface">
      <div className="section-y mx-auto max-w-5xl px-6">
        <Reveal>
          <p className="section-eyebrow mb-2">// not a PDF with a pulse</p>
          <h2 className="font-display mb-2 text-h2 font-bold tracking-tight">This site is a live demo</h2>
          <p className="mb-6 max-w-2xl text-zinc-400">
            A running program, not a slide deck: {countWord(siteRooms.length)} interactive rooms, each a small proof
            of the engineering above — plus {totals.games.toLocaleString("en-US")} rated and casual chess games,
            mined and analysed at build time. The chess finding was not flattering:{" "}
            <strong className="font-semibold text-zinc-200">
              {(thesis.decidedOnClock * 100).toFixed(1)}% of my decided games ended on a clock, not on a board
            </strong>
            .
          </p>
          {/* Was a flat row of eight room chips. It listed the rooms and
              nothing else, so the nine finished non-room routes — /hire,
              /resume, /shipped, /pulse, /blueprint, /forge, /terminal, /map,
              /weeb — had no path from this page at all. The wall renders every
              surface from the registry, so the set can't drift from the routes
              again. */}
          <SurfaceWall />
          <div className="mt-10 flex flex-wrap gap-3">
            <Link
              to="/chess"
              className="inline-flex items-center gap-2 rounded-full border border-line px-6 py-2.5 font-semibold transition hover:border-accent"
            >
              <Crown size={16} /> See the full analysis →
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/**
 * The component each fast/deep-path id (facets.ts's `homeFastPath` /
 * `homeDeepPath`) renders as. Registering a section here plus one id in
 * facets.ts is the whole cost of adding or reordering one, so-p3's actual
 * ask — a data entry, not an App.tsx reflow. The lookup lives here rather
 * than in facets.ts because facets.ts is plain data with no JSX in it, same
 * as every other `src/data/` module.
 */
const HOME_SECTIONS: Record<(typeof homeFastPath)[number], React.ComponentType> = {
  hero: Hero,
  metrics: Metrics,
  fit: FitCheck,
  casestudies: CaseStudies,
  projects: Projects,
  experience: ExperienceSection,
};

// Which registry sections defer their client hydration until scrolled near
// (see `deferBelowFold`'s own doc comment above).
//
// NOT the straight carry-over from the hardcoded per-section <Hydrate>
// wrapping this registry replaced: that original set deferred casestudies,
// projects, experience, skills (and, by the same reasoning, would have
// deferred board too) — which worked there because SiteFooter's own
// "Case studies" / "Projects" / "Experience" / "Skills" links, and
// facets.ts's "work" / "experience" / "board" hash targets, still had
// something to scroll TO the instant they were clicked: this document's
// scrollHeight already included every section in the single hardcoded
// list, hydrated or not, because none of THAT list's deferred sections had
// zero rendered height — the fallback for each was the section's own SSR
// markup being kept in the DOM, just not yet interactive. Once React
// bails out of hydrating a boundary during a genuine client-only pass
// (not the initial hydration pass), though, an unintersected <Hydrate>
// with no `fallback` renders NOTHING — zero height — until it scrolls
// into range. A scroll-to-anchor click on a target that has not rendered
// yet has nothing to scroll to, and Playwright's own locator (like a
// real find-in-page search) cannot even resolve the element to attempt
// it: e2e/navigation.spec.ts's footer tests caught this exact deadlock.
// Only `morph` (DeviceMorph, a 3D scene) is not a documented nav target
// anywhere (footer, facets.ts's hash list) and stays deferred.
const FAST_DEFERRED = new Set<(typeof homeFastPath)[number]>([]);
const DEEP_DEFERRED = new Set<(typeof homeDeepPath)[number]>(["morph"]);

const DEEP_SECTIONS: Record<(typeof homeDeepPath)[number], React.ComponentType> = {
  morph: DeviceMorph,
  shipped: ShippedShelf,
  source: ReposShowcase,
  skills: Skills,
  board: EbProfiles,
};

export function HomePage() {
  // The backtick-summons-the-terminal listener used to live here, which meant
  // it only existed on `/` — while two separate copy strings promised it worked
  // "from anywhere". It now lives in routes/__root.tsx, so the promise is true.
  return (
    <div className="min-h-screen">
      <AmbientBackground />
      <CursorAura />
      <Nav />
      <main id="main-content" tabIndex={-1}>
        {/* Fast path: the seven sections a 90-second recruiter reads, in the
            order facets.ts's `homeFastPath` declares. Metrics, FitCheck and
            Skills all used to answer "is he any good" back to back with
            DeviceMorph/ShippedShelf/ReposShowcase interleaved between the
            case studies and experience — twelve to fourteen sections before
            Contact. Skills and the three evidence sections below moved past
            it; they're still on this page, just past the fold a satisfied
            recruiter doesn't have to cross. */}
        {homeFastPath.map((id) => {
          const Section = HOME_SECTIONS[id];
          if (!FAST_DEFERRED.has(id)) return <Section key={id} />;
          return (
            <Hydrate key={id} when={deferBelowFold}>
              <Section />
            </Hydrate>
          );
        })}
        {/* The one remaining Circuit: a genuine gear change from career
            evidence into "go poke at something", not spacing. */}
        <Hydrate when={deferBelowFold}>
          <Circuit />
        </Hydrate>
        <Hydrate when={deferBelowFold}>
          <Doorway />
        </Hydrate>
        {/* Writing lives in its own world now (/ink). What stays here is the
            doorway, now carrying boardArc's own line instead of just a link
            to it — the homepage was 14,000px because it was carrying two
            lives in one scroll. */}
        {/* NOT deferred, unlike above: this deferral was only ever correct
            because Contact used to be the LAST thing on the page — a boundary
            with nothing after it reveals itself naturally as a visitor scrolls
            toward "the end". The deep path below moved five more sections
            after it, so a below-fold <Hydrate> here would sit mid-page with
            real content on both sides and its zero-height Suspense placeholder
            would be a real layout shift. Light (a CTA), so hydrating it with
            the fast path costs little. The site footer used to render INSIDE
            Contact, which put "Elsewhere", the ticker and the "Built with"
            line mid-page with five sections after them; it is now the last
            thing in the document, after the deep path, like every other
            route's footer. */}
        <InkDoorway />
        <Contact />
        {/* Deep path: the mechanism-level evidence (multiplatform proof, the
            shipped shelf, the repo wall, the full skills cloud) plus EB
            Profiles (so-p1-soul-surfaced) for the visitor who kept scrolling
            past Contact rather than the one who stopped there. */}
        {homeDeepPath.map((id) => {
          const Section = DEEP_SECTIONS[id];
          if (!DEEP_DEFERRED.has(id)) return <Section key={id} />;
          return (
            <Hydrate key={id} when={deferBelowFold}>
              <Section />
            </Hydrate>
          );
        })}
      </main>
      <SiteFooter />
    </div>
  );
}
