import { ArrowUpRight, PenLine, Rss } from "lucide-react";
import { Github } from "./lib/brandIcons";
import { Link } from "@tanstack/react-router";
import { writing, writingGeneratedAt } from "./data/writing.ts";
import { Reveal } from "./Reveal.tsx";
import { StaggerReveal } from "./StaggerReveal.tsx";
import { TiltCard } from "./TiltCard.tsx";
import { openChat } from "./FloatingChat.tsx";
import { useSectionNav } from "./lib/navigation.ts";
import { useNow } from "./lib/useSky.ts";
import { WorldSwitch } from "./WorldSwitch.tsx";
import { EvidenceChip } from "./EvidenceChip.tsx";
import { LoopdownCast, seriesArt, leadCastIdOf, castArt, newestLiveLesson, lessonAgeLabel } from "./LoopdownCast.tsx";
import { heavy } from "./lib/assetBase.ts";
import VoiceMeasured from "./VoiceMeasured.tsx";
import {
  LOOPDOWN_REPO,
  PLATFORMS,
  SERIES_PROJECT,
  accentOf,
  titleize,
} from "./data/writingMeta.ts";

/**
 * The Loopdown — the engineering half of the writing, at /loopdown. Field
 * notes and the cast of personified bugs they star, pulled from
 * github.com/darkpandawarrior/the-loopdown via scripts/gen-loopdown.mjs so it
 * stays in sync with what's published.
 *
 * This used to render the creative archive too, and so did WritingSection on
 * /ink: the same corpus, twice, in two skins. The two halves are split by
 * world now. Engineering artifacts are what someone arriving at a control-room
 * page came for, so the lessons and the cast stay here and the archive lives
 * in the world it was written in. Each page keeps one sentence pointing at the
 * other, which is a cross-link; two full grids was a fork.
 */

export function WritingView() {
  const { goToSection } = useSectionNav();
  const { lessons, series } = writing;
  const now = useNow();
  const sorted = [...lessons].sort((a, b) => {
    if ((a.status === "published") !== (b.status === "published")) return a.status === "published" ? -1 : 1;
    return (b.created || "").localeCompare(a.created || "");
  });
  // loopdown-soon-wall: 17 lessons rendered as full cards, 14 of them SOON
  // stubs with no read link — 82% placeholder, and roughly 14 phone screens
  // of near-identical cards before Series and Cast. Only the published ones
  // earn the full card; the rest collapse behind a count.
  const live = sorted.filter((l) => l.status === "published");
  const soon = sorted.filter((l) => l.status !== "published");
  const newest = newestLiveLesson();
  const ageLabel = newest?.created ? lessonAgeLabel(newest.created, now) : null;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-ink/80 backdrop-blur">
        {/* Wraps. "Back to portfolio" plus the Ask pill is wider than a 320px
            window — a Fold's cover screen — and with html{overflow-x:hidden}
            the page does not scroll, it just loses the right-hand button. */}
        <nav className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-4">
          {/* loopdown-no-worldswitch: this was a bespoke "Back to portfolio"
              button whose copy disagreed with every other world page's own
              back link ("The Build" on /ink, "The Ink" on /anthology). This
              is the only navigation the docstring above calls constant
              across both worlds, and /loopdown was the one page missing it. */}
          <WorldSwitch current="build" />
          <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-2">
            {/* loopdown-no-worldswitch: these three carried `hidden sm:block`
                with no menu replacement, so a 390px phone lost Projects,
                Storyboard and Résumé outright — there was no way to reach
                Résumé from this page at all. */}
            <button type="button" onClick={() => goToSection("projects")} className="nav-link text-sm text-zinc-400 transition hover:text-accent">
              Projects
            </button>
            <Link to="/map" className="nav-link text-sm text-zinc-400 transition hover:text-accent">
              Storyboard
            </Link>
            <Link to="/resume" className="nav-link text-sm text-zinc-400 transition hover:text-accent">
              Résumé
            </Link>
            <a href={LOOPDOWN_REPO} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-sm text-zinc-400 transition hover:text-accent">
              <Github size={15} /> the-loopdown
            </a>
            <a href="/feed.xml" className="flex items-center gap-1.5 text-sm text-zinc-400 transition hover:text-accent" title="Atom feed of the field notes">
              <Rss size={15} /> RSS
            </a>
            <button
              onClick={() => openChat()}
              className="rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-ink transition hover:bg-accent-dim"
            >
              Ask about my work
            </button>
          </div>
        </nav>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-5xl px-6">
        {/* hero */}
        <section className="section-y">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex w-fit items-center gap-2 rounded-full border border-line bg-card/80 px-4 py-1.5 text-xs font-medium text-zinc-300">
              <PenLine size={13} className="text-accent" /> The Loopdown
            </span>
            <EvidenceChip
              file="writing.ts"
              stamp={writingGeneratedAt}
              source="github.com/darkpandawarrior/the-loopdown"
            />
          </div>
          {/* Deliberately smaller than a landing-page hero, same demotion excelsior
              documents: this is a writing hub, not a doorway page. */}
          <h1 className="font-display mt-5 text-h2 font-bold tracking-tight">
            Field notes from an engineer who <span className="hero-shimmer">writes.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-zinc-400">
            Short, sharp lessons pulled from real Android and KMP work, each with a recurring cast of
            personified bugs. One idea, written once, adapted to dev.to, Medium, Hashnode, and
            LinkedIn.
          </p>
          {/* reality-spec.md#6: "SSR: the absolute date". The row itself
              renders as soon as there's a newest lesson to name, carrying
              just the absolute date; ageLabel is null until the client clock
              mounts (see lessonAgeLabel), and only then does " · N d ago"
              hydrate in. Gating the whole row on ageLabel too would drop the
              absolute date from SSR as well, which is the one thing this
              spec line says must never happen. */}
          {newest && (
            <p className="mt-2 font-mono text-xs text-muted" data-testid="newest-lesson-age">
              Newest: <span className="text-zinc-300">{newest.title}</span>, {newest.created}
              {ageLabel ? ` · ${ageLabel}` : ""}
            </p>
          )}
        </section>

        {/* lessons */}
        <section className="border-t border-line section-y">
          <h2 className="font-display text-xs font-bold uppercase tracking-widest text-muted">Lessons</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {live.map((l, i) => {
              const accent = accentOf(l.series);
              const live = l.status === "published";
              const links = PLATFORMS.filter((p) => l.links?.[p.key]);
              const avatar = castArt(leadCastIdOf(l.series) ?? "");
              return (
                <Reveal key={l.slug} className="h-full" delay={(i % 2) * 100}>
                <TiltCard>
                <div
                  className="panel-sm card-elevated flex h-full flex-col p-5"
                  style={{ borderLeft: `3px solid ${accent}` }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider" style={{ color: accent }}>
                      {avatar && (
                        <img
                          src={heavy(avatar.src)}
                          alt={avatar.alt}
                          width={avatar.width}
                          height={avatar.height}
                          loading="lazy"
                          className="h-6 w-6 rounded-full object-cover"
                        />
                      )}
                      {titleize(l.series) || l.pillar}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${live ? "bg-accent/15 text-accent" : "border border-line text-muted"}`}>
                      {live ? "LIVE" : "SOON"}
                    </span>
                  </div>
                  <h3 className="mt-2 font-display text-lg font-bold leading-snug tracking-tight text-zinc-100">
                    {l.title}
                  </h3>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {(l.tags || []).slice(0, 3).map((t) => (
                      <span key={t} className="rounded border border-line px-2 py-0.5 text-[11px] text-zinc-400">{t}</span>
                    ))}
                  </div>
                  <div className="mt-auto pt-4">
                    {links.length > 0 && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1">
                        <span className="kicker">Read on</span>
                        {links.map((p) => (
                          <a
                            key={p.key}
                            href={l.links![p.key]}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-0.5 text-xs font-medium transition hover:underline"
                            style={{ color: accent }}
                          >
                            {p.label} <ArrowUpRight size={12} />
                          </a>
                        ))}
                      </div>
                    )}
                    {l.series && SERIES_PROJECT[l.series] && (
                      <a
                        href={SERIES_PROJECT[l.series].href}
                        className="mt-2.5 inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-[11px] text-zinc-400 transition hover:border-accent/50 hover:text-accent"
                      >
                        {SERIES_PROJECT[l.series].label} →
                      </a>
                    )}
                  </div>
                </div>
                </TiltCard>
                </Reveal>
              );
            })}
          </div>
          {soon.length > 0 && (
            <details className="mt-5">
              <summary className="cursor-pointer font-mono text-[11px] uppercase tracking-widest text-muted transition hover:text-accent">
                +{soon.length} more in progress
              </summary>
              <ul className="mt-3 flex flex-col divide-y divide-line">
                {soon.map((l) => (
                  <li key={l.slug} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold text-muted">SOON</span>
                    <span className="font-mono text-[11px] uppercase tracking-wider" style={{ color: accentOf(l.series) }}>
                      {titleize(l.series) || l.pillar}
                    </span>
                    <span className="text-sm text-zinc-300">{l.title}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        {/* series */}
        <section className="border-t border-line section-y">
          <h2 className="font-display text-xs font-bold uppercase tracking-widest text-muted">Series</h2>
          <div className="mt-5 flex flex-wrap gap-3">
            <StaggerReveal step={50}>
            {series.map((s) => {
              const cover = seriesArt(s.id);
              return (
                // The landing target for FieldNotes' chips, which carry
                // `hash={`series-${n.id}`}`. Without an id here twelve
                // differently-labelled chips all resolved to the same unfiltered
                // index. scroll-mt-24 keeps the chip clear of the sticky header.
                <span
                  key={s.id}
                  id={`series-${s.id}`}
                  className="flex scroll-mt-24 items-center gap-2 rounded-full border bg-card py-2 pl-2 pr-4 text-sm text-zinc-200"
                  style={{ borderColor: `${accentOf(s.id)}55` }}
                >
                  {cover ? (
                    <img
                      src={heavy(cover.src)}
                      alt={cover.alt}
                      width={cover.width}
                      height={cover.height}
                      loading="lazy"
                      className="h-6 w-6 rounded-full object-cover"
                    />
                  ) : (
                    <span className="h-2 w-2 rounded-full" style={{ background: accentOf(s.id) }} />
                  )}
                  {s.title}
                  <span className="text-xs text-muted">{s.episodes}</span>
                </span>
              );
            })}
            </StaggerReveal>
          </div>
        </section>

        {/* The bestiary: generated portraits for the recurring cast, replacing
            the plain appearance-count chips this used to be (REC-9, M39: the
            generated cast portraits replace the earlier FNV-sigil plan, and
            the gallery IS the bestiary). */}
        <LoopdownCast />

        {/* Voice, measured (OD6 default: /loopdown), the same "a green build
            that proves nothing" doctrine as the writing hub's own evidence
            chips above, applied to the writing itself rather than to a
            generator's freshness. */}
        <section className="border-t border-line section-y">
          <VoiceMeasured />
        </section>

        {/* The other world, in one sentence. The archive grid that used to sit
            here was the same corpus /ink renders, so a reader who followed
            either page to the end met the same pieces twice and neither page
            was the canonical one. It is a link now, not a fork. */}
        <section className="border-t border-line section-y">
          <p className="max-w-2xl text-zinc-400">
            Everything I wrote before I wrote code, the magazine years, the societies and the archive
            they produced, lives in{" "}
            <Link
              to="/ink"
              className="font-semibold text-accent underline decoration-accent/40 underline-offset-2 transition hover:decoration-accent"
            >
              The Ink
            </Link>
            .
          </p>
        </section>
      </main>
    </div>
  );
}
